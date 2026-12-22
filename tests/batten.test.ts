import { test, expect } from 'bun:test';
import { handle } from '../src/server/http.ts';
import { authenticate } from '../src/server/auth.ts';
import { FeedbackStore } from '../src/server/feedback.ts';
import { BattenComments, battenLocalConfig } from '../src/server/batten/comments.ts';
import { database, input, profile, resolver, site, token } from './helpers.ts';

// Batten-only checks (SD-009). scripts/batten-test.ts supplies the host and its profile:
// person-1 and person-2 hold group grants on both sites, person-2 is denied `comment` on
// guide-batten, and person-3 is a verified email-domain member with no batten grant.
const enabled = profile === 'batten';
const config = enabled ? battenLocalConfig(JSON.parse(process.env.CONCOURSE_BATTEN ?? 'null')) : undefined;
const sites = [{ ...site, id: 'guide-batten' }, { ...site, id: 'second-batten', origin: 'https://second.example', audience: 'second-aud' }];

function call(path: string, identity: string, init: RequestInit = {}, origin = site.origin): Promise<Response> {
  const data = database(), headers = new Headers(init.headers);
  headers.set('Cf-Access-Jwt-Assertion', identity);
  return handle(new Request(`${origin}/__concourse/${path}`, { ...init, headers }), {
    sites, store: new BattenComments(config!), feedback: new FeedbackStore(data.connection),
    authenticate: (request, s) => authenticate(request, s, resolver),
  });
}
const post = (value: unknown, identity: string, origin = site.origin) => call('comments', identity,
  { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(value) }, origin);
const read = 'comments?resource=reference%2Fkeys.md&anchor=equality';

test.skipIf(!enabled)('batten entitlements refuse a verified site member who holds no grant @covers US-003-AC2', async () => {
  const outsider = await token({ sub: 'person-3', name: 'Kai' });
  expect((await call('session', outsider)).status).toBe(200);
  expect((await call(read, outsider)).status).toBe(403);
  expect((await post(input(), outsider)).status).toBe(403);
});

test.skipIf(!enabled)('a batten deny row wins over the group grant for one action', async () => {
  const sol = await token({ sub: 'person-2', name: 'Sol' });
  expect((await call(read, sol)).status).toBe(200);
  expect((await post(input(), sol)).status).toBe(403);
  expect((await post(input(), await token({ sub: 'person-2', name: 'Sol', aud: 'second-aud' }), 'https://second.example')).status).toBe(201);
});

test.skipIf(!enabled)('a verified subject with no batten actor mapping is refused', async () => {
  expect((await call(read, await token({ sub: 'person-9' }))).status).toBe(403);
});

test.skipIf(!enabled)('one retry key on two sites stores two comments with their own author label', async () => {
  const value = input();
  const first = await post(value, await token());
  const second = await post(value, await token({ aud: 'second-aud' }), 'https://second.example');
  expect([first.status, second.status]).toEqual([201, 201]);
  const [a, b] = [(await first.json()).comment, (await second.json()).comment];
  expect(a.id).not.toBe(b.id); expect(a.author).toBe('Mira');
});

test.skipIf(!enabled)('the batten application takes no author, subject or site authority from its caller', async () => {
  const api = `${config!.origin}/apps/${config!.app}/api`, headers = { origin: config!.origin, 'content-type': 'application/json' };
  const login = await fetch(`${api}/local-session`, { method: 'POST', headers, body: JSON.stringify({ actor: 'person-1' }) });
  const cookie = /batten_local=[^;]+/.exec(login.headers.get('set-cookie') ?? '')?.[0] ?? '';
  const base = { site: 'guide-batten', resource: 'direct.md', anchor: 'page', revision: 'v1', quote: '', body: 'Direct call', request_id: crypto.randomUUID() };
  const invoke = (inputs: Record<string, unknown>, key: string | null = crypto.randomUUID().replaceAll('-', '')) =>
    fetch(`${api}/operations/add_comment`, { method: 'POST', headers: { ...headers, cookie }, body: JSON.stringify(key ? { inputs, key } : { inputs }) });
  expect((await invoke({ ...base, author: 'Admin' })).status).toBe(400);
  expect((await invoke({ ...base, subject: 'person-2' })).status).toBe(400);
  expect((await invoke(base, null)).status).toBe(400);
  expect((await invoke({ ...base, site: 'unconfigured' })).status).toBe(403);
  const accepted = await invoke(base);
  expect(accepted.status).toBe(200);
  expect((await accepted.json()).result.comment.author).toBe('Mira');
});
