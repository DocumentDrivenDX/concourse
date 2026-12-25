import { Database } from 'bun:sqlite';
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from 'jose';
import { CommentStore, type Connection } from '../src/server/store.ts';
import { D1Management } from '../src/server/management/d1/repository.ts';
import { FeedbackStore } from '../src/server/feedback.ts';
import { authenticate } from '../src/server/auth.ts';
import { handle } from '../src/server/http.ts';
import type { CommentRepository } from '../src/server/ports.ts';
import { BattenComments, battenLocalConfig } from '../src/server/batten/comments.ts';
import type { Site, CommentInput } from '../src/shared/types.ts';
export const site: Site = { id: 'guide', origin: 'https://guide.example', issuer: 'https://team.cloudflareaccess.com', audience: 'guide-aud', domains: ['example.org'], emails: [] };
const pair = await generateKeyPair('RS256');
export const jwk = await exportJWK(pair.publicKey); jwk.kid = 'test-key'; jwk.alg = 'RS256';
export const resolver = createLocalJWKSet({ keys: [jwk] });
export async function token(overrides: Record<string, unknown> = {}): Promise<string> {
  return new SignJWT({ sub: 'person-1', email: 'mira@example.org', name: 'Mira', iss: site.issuer, aud: site.audience,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300, ...overrides })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' }).sign(pair.privateKey);
}
export function database(): { db: Database; connection: Connection; store: CommentStore } {
  const db = new Database(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const connection = { prepare(sql: string) { let values: unknown[] = [];
    const statement = { bind(...args: unknown[]) { values = args; return statement; },
      async first() { return db.query(sql).get(...values as never[]) ?? null; },
      async all() { return { results: db.query(sql).all(...values as never[]) }; } };
    return statement;
  } } as unknown as Connection;
  return { db, connection, store: new CommentStore(connection) };
}
export function input(overrides: Partial<CommentInput> = {}): CommentInput {
  return { resource: 'reference/keys.md', anchor: 'equality', revision: 'v1', quote: 'Equality',
    body: 'Clarify nullability.', requestId: crypto.randomUUID(), ...overrides };
}
// CONTRACT-001 runs against the selected host profile's comment port. `native` is the
// SQLite stand-in for D1; `batten` is the batten local host started by scripts/batten-test.ts.
export const profile = process.env.CONCOURSE_HOST === 'batten' ? 'batten' : 'native';
const batten = profile === 'batten' ? battenLocalConfig(JSON.parse(process.env.CONCOURSE_BATTEN ?? 'null')) : undefined;
let fixtures = 0;
export async function fixture() {
  const data = database(); data.db.exec(await Bun.file('migrations/0001_comments.sql').text());
  data.db.exec(await Bun.file('migrations/0002_feedback.sql').text());
  data.db.exec(await Bun.file('migrations/0003_management.sql').text());
  // One batten store serves the whole run, so each fixture gets fresh site partitions.
  const suffix = batten ? `-${++fixtures}` : '';
  const configured = [{ ...site, id: site.id + suffix, maintainers: ['owner@example.org', 'feedback@example.org'], moderators: ['moderator@example.org', 'owner@example.org'] }, { ...site, id: 'second' + suffix, origin: 'https://second.example', audience: 'second-aud', maintainers: ['other@example.org'] }];
  const store: CommentRepository = batten ? new BattenComments(batten) : data.store;
  const count = async (resource: string, anchor: string): Promise<number> => batten
    ? (await store.list(site.id + suffix, { subject: `${site.issuer}|person-1`, displayName: 'Mira', email: 'mira@example.org' }, resource, anchor)).comments.length
    : (data.db.query('SELECT count(*) AS n FROM comments WHERE resource = ? AND anchor = ?').get(resource, anchor) as { n: number }).n;
  const call = async (path: string, init: RequestInit = {}, identity: string | null | undefined = undefined, origin = site.origin) => {
    if (identity === undefined) identity = await token();
    const headers = new Headers(init.headers); if (identity) headers.set('Cf-Access-Jwt-Assertion', identity);
    return handle(new Request(origin + '/__concourse/' + path, { ...init, headers }), {
      sites: configured, management: new D1Management(data.connection), adminAssets: await Bun.file('dist/admin-assets.json').json().catch(() => ({})), store, feedback: new FeedbackStore(data.connection), authenticate: (r, s) => authenticate(r, s, resolver),
    });
  };
  const post = (value: unknown, identity?: string | null, origin = site.origin) => call('comments', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(value),
  }, identity, origin);
  return { ...data, call, post, count };
}
