// Runs CONTRACT-001's native suite against the batten local host profile (SD-009).
// Fabricated people only, a fresh store per run, loopback only. Needs uv and network
// access on the first run to fetch the pinned batten commit.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { site } from '../tests/helpers.ts';

const project = 'hosts/batten';
const port = 20000 + Math.floor(Math.random() * 20000);
const partitions = 32;
// Partitions for the shared suite, plus two sites for the batten-only checks.
const sites = [...Array.from({ length: partitions }, (_, n) => [`guide-${n + 1}`, `second-${n + 1}`]).flat(), 'guide-batten', 'second-batten'];
// person-3 is a verified site member by email domain but holds no batten grant.
const people = { 'person-1': 'Mira', 'person-2': 'Sol', 'person-3': 'Kai' };
const profile = {
  port, sites, people,
  groups: { members: ['person-1', 'person-2'] },
  grants: [
    ...sites.map(id => ({ id: `members-${id}`, subject_kind: 'group', subject: 'members', action: '*', resource_kind: 'site', resource_id: id, effect: 'allow' })),
    { id: 'person-2-no-comment', subject_kind: 'person', subject: 'person-2', action: 'comment', resource_kind: 'site', resource_id: 'guide-batten', effect: 'deny' },
  ],
};
const actors = Object.fromEntries(Object.keys(people).map(actor => [`${site.issuer}|${actor}`, actor]));

async function run(args: string[], env: Record<string, string> = {}): Promise<void> {
  const child = Bun.spawn(args, { stdout: 'inherit', stderr: 'inherit', env: { ...process.env, ...env } });
  if (await child.exited !== 0) throw new Error(`${args.join(' ')} failed`);
}

const root = await mkdtemp(join(tmpdir(), 'concourse-batten-'));
const profilePath = join(root, 'profile.json'), data = join(root, 'data');
await writeFile(profilePath, JSON.stringify(profile));
let server: ReturnType<typeof Bun.spawn> | undefined;
try {
  await run(['uv', 'run', '--frozen', '--project', project, 'python', '-m', 'concourse_batten.model', '--check']);
  await run(['uv', 'run', '--frozen', '--project', project, 'concourse-batten', 'init', '--profile', profilePath, '--data', data]);
  server = Bun.spawn(['uv', 'run', '--frozen', '--project', project, 'concourse-batten', 'serve', '--profile', profilePath, '--data', data],
    { stdout: 'pipe', stderr: 'inherit' });
  const reader = (server.stdout as ReadableStream<Uint8Array>).getReader();
  let output = '';
  const deadline = Date.now() + 120_000;
  while (!output.includes('"ready": true')) {
    if (Date.now() > deadline) throw new Error('batten host did not become ready');
    const part = await reader.read();
    if (part.done) throw new Error(`batten host exited: ${output}`);
    output += new TextDecoder().decode(part.value);
  }
  reader.releaseLock();
  const config = JSON.stringify({ origin: `http://127.0.0.1:${port}`, app: 'concourse', actors });
  await run(['bun', 'test', '--timeout', '60000', 'tests/server.test.ts', 'tests/contract.test.ts', 'tests/batten.test.ts'], { CONCOURSE_HOST: 'batten', CONCOURSE_BATTEN: config });
} finally {
  server?.kill('SIGTERM');
  await server?.exited;
  await rm(root, { recursive: true, force: true });
}
