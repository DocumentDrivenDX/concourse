// Some tests read build outputs. `bun run test` and `bun run check` build first; a bare
// `bun test` does not, so these tests fail with the build instruction instead of a
// misleading error (a missing worker, or a 404 from an empty admin asset manifest).
export async function requireBuilt(path: string): Promise<void> {
  if (!(await Bun.file(path).exists())) throw new Error(`${path} is missing: run \`bun run build && bun scripts/site.ts\` first, or use \`bun run test\`.`);
}
