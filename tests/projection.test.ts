import { test, expect } from 'bun:test';
import { fixture, token, input, site } from './helpers.ts';
const owner = await token({ sub: 'owner', email: 'owner@example.org', name: 'Owner' });
const moderator = await token({ sub: 'moderator', email: 'moderator@example.org', name: 'Moderator' });
const post = (value: unknown): RequestInit => ({ method: 'POST', headers: { origin: site.origin, 'content-type': 'application/json' }, body: JSON.stringify(value) });

test('CONTRACT-003 index unavailable: an emptied or incomplete search index yields 503 on searches, never a false zero', async () => {
  for (const [family, index, who] of [['feedback', 'feedback_search', owner], ['discussions', 'comment_search', moderator]] as const) {
    const f = await fixture();
    try {
      for (const body of ['Indexed first', 'Indexed second']) {
        if (family === 'feedback') await f.call('feedback', post({ ...input({ body }), kind: 'question' })); else await f.post(input({ body }));
      }
      const search = { q: 'indexed' };
      const before = await (await f.call(`admin/${family}/query`, post(search), who)).json();
      expect(before.matchedCount).toBe(2);
      f.db.exec(`DELETE FROM ${index} WHERE rowid = 2`);
      for (const action of ['query', 'summary']) expect([family, 'partial', action, (await f.call(`admin/${family}/${action}`, post(search), who)).status]).toEqual([family, 'partial', action, 503]);
      f.db.exec(`DELETE FROM ${index}`);
      for (const action of ['query', 'summary']) {
        const response = await f.call(`admin/${family}/${action}`, post(search), who);
        expect([family, 'empty', action, response.status]).toEqual([family, 'empty', action, 503]);
        expect(typeof (await response.json()).error).toBe('string');
      }
      // Unfiltered reads do not use the index and stay available.
      expect((await f.call(`admin/${family}/query`, post({}), who)).status).toBe(200);
    } finally { f.db.close(); }
  }
});
