import { test, expect } from 'bun:test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sourceDigest } from '../scripts/site-digests.ts';

const script = resolve('scripts/site-digests.ts');
const publish = '<!-- helix:publish audience=developer page=index kind=explanation voice=reader-guide budget=1000 reviewed=2026-01-01/reader/0123456789abcdef -->';

test('site digest refresh rewrites only stale helix:source lines, even for a path containing $` $\' $&', async () => {
  const root = await mkdtemp(join(tmpdir(), 'concourse-digests-'));
  try {
    await mkdir(join(root, 'site'));
    const sources = { 'p$`.md': 'one\n', "q$'.md": 'two\n', 'r$&.md': 'three\n', 'current.md': 'four\n' };
    for (const [name, text] of Object.entries(sources)) await Bun.write(join(root, name), text);
    const lines = [publish, ...Object.keys(sources).map(name => `<!-- helix:source ${name} sha256:${name === 'current.md' ? sourceDigest('four\n') : '0000000000000000'} -->`), '<main>Body</main>', ''];
    const page = lines.join('\n');
    for (const name of ['index.html', 'guide.html', 'hosting.html']) await Bun.write(join(root, 'site', name), page);
    const run = (args: string[]) => Bun.spawnSync(['bun', script, ...args], { cwd: root });
    expect(run(['--check']).exitCode).toBe(1);
    expect(await Bun.file(join(root, 'site/index.html')).text()).toBe(page);
    expect(run([]).exitCode).toBe(0);
    const updated = (await Bun.file(join(root, 'site/index.html')).text()).split('\n');
    expect(updated.length).toBe(lines.length);
    expect(updated.filter(l => l.includes('reviewed='))).toEqual([publish]);
    updated.forEach((line, i) => { if (!lines[i]!.startsWith('<!-- helix:source')) expect(line).toBe(lines[i]!); });
    for (const [name, text] of Object.entries(sources)) expect(updated).toContain(`<!-- helix:source ${name} sha256:${sourceDigest(text)} -->`);
    expect(run(['--check']).exitCode).toBe(0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
