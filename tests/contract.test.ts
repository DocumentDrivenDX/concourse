import { test, expect } from 'bun:test';
import { fixture, input, site, token, profile } from './helpers.ts';
import { sites } from '../src/server/config.ts';
import { handle } from '../src/server/http.ts';
import { decodeJwt } from 'jose';

const list = 'comments?resource=reference%2Fkeys.md&anchor=equality';
// Stored rows are counted through the fixture so the same checks run on the native and batten profiles.
const stored = (f: Awaited<ReturnType<typeof fixture>>, resource = 'reference/keys.md', anchor = 'equality') => f.count(resource, anchor);
// All rows, native only: proves rejected posts stored nothing, including contexts the batten host cannot list.
const total = (f: Awaited<ReturnType<typeof fixture>>) => (f.db.query('SELECT count(*) AS n FROM comments').get() as { n: number }).n;

test('CONTRACT-001 limits: resource and anchor over 512, revision over 128 and quote over 500 return 400', async () => {
  const f = await fixture();
  expect((await f.post(input({ resource: 'r'.repeat(512) }))).status).toBe(201);
  for (const over of [{ resource: 'r'.repeat(513) }, { anchor: 'a'.repeat(513) }, { revision: 'v'.repeat(129) }, { quote: 'q'.repeat(501) }]) {
    expect((await f.post(input(over))).status).toBe(400);
  }
  expect((await f.post(input({ anchor: 'a'.repeat(512), revision: 'v'.repeat(128), quote: 'q'.repeat(500) }))).status).toBe(201);
  expect(await stored(f, 'r'.repeat(512))).toBe(1);
  expect(await stored(f, 'reference/keys.md', 'a'.repeat(512))).toBe(1);
  if (profile === 'native') expect(total(f)).toBe(2);
  f.db.close();
});
test('CONTRACT-001 limits: bounds count Unicode code points, not UTF-16 units', async () => {
  const f = await fixture(), astral = (n: number) => '\u{1F600}'.repeat(n);
  expect((await f.post(input({ resource: astral(512) }))).status).toBe(201);
  expect((await f.post(input({ resource: astral(513) }))).status).toBe(400);
  expect((await f.call(`comments?resource=${encodeURIComponent(astral(512))}&anchor=a`)).status).toBe(200);
  expect((await f.call(`comments?resource=${encodeURIComponent(astral(513))}&anchor=a`)).status).toBe(400);
  expect(await stored(f, astral(512))).toBe(1);
  if (profile === 'native') expect(total(f)).toBe(1);
  f.db.close();
});
test('CONTRACT-001 limits: GET query values up to 512 code points pass and over 512 return 400', async () => {
  const f = await fixture();
  expect((await f.call(`comments?resource=${'r'.repeat(513)}&anchor=a`)).status).toBe(400);
  expect((await f.call(`comments?resource=r&anchor=${'a'.repeat(513)}`)).status).toBe(400);
  expect((await f.call('comments?anchor=a')).status).toBe(400);
  expect((await f.call(`comments?resource=${'r'.repeat(512)}&anchor=a`)).status).toBe(200);
  expect((await f.call(`comments?resource=r&anchor=${'a'.repeat(512)}`)).status).toBe(200);
  f.db.close();
});
test('CONTRACT-001 requestId: anything but a UUID v4 returns 400', async () => {
  const f = await fixture();
  for (const requestId of ['not-a-uuid', '', '123e4567-e89b-12d3-a456-426614174000', '123e4567-e89b-42d3-c456-426614174000']) {
    expect((await f.post(input({ requestId }))).status).toBe(400);
  }
  expect(await stored(f)).toBe(0);
  f.db.close();
});
test('CONTRACT-001 writes: non-JSON content type returns 400 and stores nothing', async () => {
  const f = await fixture();
  for (const type of ['text/plain', 'application/x-www-form-urlencoded']) {
    const r = await f.call('comments', { method: 'POST', headers: { origin: site.origin, 'content-type': type }, body: JSON.stringify(input()) });
    expect(r.status).toBe(400);
  }
  expect(await stored(f)).toBe(0);
  f.db.close();
});
test('CONTRACT-001 cursor: before=0 and negative values return 400', async () => {
  const f = await fixture();
  for (const before of ['0', '-1', '1.5', '']) expect((await f.call(`${list}&before=${before}`)).status).toBe(400);
  f.db.close();
});
test('CONTRACT-001 methods: PUT and DELETE return 405', async () => {
  const f = await fixture();
  for (const method of ['PUT', 'DELETE']) {
    const r = await f.call('comments', { method, headers: { origin: site.origin, 'content-type': 'application/json' }, body: method === 'PUT' ? '{}' : undefined });
    expect(r.status).toBe(405);
  }
  f.db.close();
});
test('CONTRACT-001 headers: every JSON response has nosniff and no CORS headers', async () => {
  const f = await fixture();
  const ok = await f.post(input());
  const responses = [ok, await f.post(input()), await f.post(input({ requestId: 'bad' })), await f.call(list), await f.call('session'),
    await f.call('session', {}, null), await f.call('comments', { method: 'PUT' }), await f.call('nowhere'),
    await f.call('session', {}, undefined, 'https://unknown.example')];
  expect(responses.map(r => r.status)).toEqual([201, 201, 400, 200, 200, 401, 405, 404, 404]);
  for (const r of responses) {
    expect(r.headers.get('content-type')).toContain('application/json');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect([...r.headers.keys()].filter(k => k.startsWith('access-control-'))).toEqual([]);
  }
  f.db.close();
});
test('CONTRACT-001 origin: matching Origin with sec-fetch-site cross-site returns 403 and stores nothing', async () => {
  const f = await fixture();
  const r = await f.call('comments', { method: 'POST', headers: { origin: site.origin, 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' }, body: JSON.stringify(input()) });
  expect(r.status).toBe(403);
  expect(await stored(f)).toBe(0);
  const same = await f.call('comments', { method: 'POST', headers: { origin: site.origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify(input()) });
  expect(same.status).toBe(201);
  f.db.close();
});
// The batten profile's store is a remote host, so a thrown store error can only be injected natively.
test.if(profile === 'native')('CONTRACT-001 errors: a store failure returns 503 with a generic body that leaks no detail', async () => {
  const f = await fixture();
  const secret = 'SQLITE_CORRUPT secret-table-detail';
  f.store.add = async () => { throw new Error(secret); };
  f.store.list = async () => { throw new Error(secret); };
  for (const r of [await f.post(input()), await f.call(list)]) {
    expect(r.status).toBe(503);
    const text = await r.text();
    expect(Object.keys(JSON.parse(text))).toEqual(['error']);
    expect(text).not.toContain(secret);
    expect(text).not.toContain(String(decodeJwt(await token()).email));
    expect(text).not.toContain('stack');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  }
  f.db.close();
});
test('CONTRACT-001 config: HTTP origin, HTTP issuer, non-Access issuer and issuer with a path throw', () => {
  expect(() => sites(JSON.stringify([site]))).not.toThrow();
  for (const bad of [{ origin: 'http://guide.example' }, { issuer: 'http://team.cloudflareaccess.com' }, { issuer: 'https://team.example.com' },
    { issuer: 'https://team.cloudflareaccess.com/cdn-cgi/access' }, { origin: 'https://guide.example/path' }]) {
    expect(() => sites(JSON.stringify([{ ...site, ...bad }]))).toThrow();
  }
});
test('CONTRACT-001 errors: an unavailable verifier returns 503 with a generic body', async () => {
  const f = await fixture();
  const deps = { sites: [site], store: f.store, authenticate: async () => { throw new Error('JWKS fetch failed: secret-endpoint'); } } as unknown as Parameters<typeof handle>[1];
  const r = await handle(new Request(site.origin + '/__concourse/session'), deps);
  expect(r.status).toBe(503);
  const text = await r.text();
  expect(Object.keys(JSON.parse(text))).toEqual(['error']);
  expect(text).not.toContain('secret-endpoint');
  f.db.close();
});
