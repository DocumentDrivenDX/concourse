// Refreshes the `helix:source` digests in site/*.html after a cited source changes.
// It never touches the `reviewed=` marker: a changed source still needs a reader to
// confirm the page text, and the listed pages are the ones to re-read.
// Usage: bun scripts/site-digests.ts [--check]
const pages = ['index.html', 'guide.html', 'hosting.html'];
const check = process.argv.includes('--check');

// Same normalization as tests/site.test.ts: trailing spaces trimmed per line, one final
// empty line ignored, LF line endings; the first 16 hex digits of SHA-256.
export function sourceDigest(text: string): string {
  const lines = text.split(/\r?\n/).map(l => l.trimEnd()).filter((_, i, a) => i < a.length - 1 || a[i] !== '');
  return new Bun.CryptoHasher('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

if (import.meta.main) {
  const stale: string[] = [];
  for (const page of pages) {
    const path = `site/${page}`, html = await Bun.file(path).text();
    let next = html;
    for (const [marker, source, digest] of html.matchAll(/<!-- helix:source (\S+) sha256:([a-f0-9]{16}) -->/g)) {
      const current = sourceDigest(await Bun.file(source!).text());
      if (current === digest) continue;
      stale.push(`${page}: ${source} ${digest} -> ${current}`);
      // A replacer function: a string replacement would expand $` $' $& inside the path.
      next = next.replace(marker, () => `<!-- helix:source ${source} sha256:${current} -->`);
    }
    if (!check && next !== html) await Bun.write(path, next);
  }
  for (const line of stale) console.log(line);
  if (stale.length === 0) console.log('site digests are current');
  else if (check) { console.error('stale site digests: run `bun scripts/site-digests.ts`, then re-read the listed pages'); process.exit(1); }
  else console.log('updated; re-read the listed pages before requesting review');
}
