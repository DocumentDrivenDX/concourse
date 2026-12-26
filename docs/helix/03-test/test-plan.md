---
ddx:
  id: TP-001
  type: test-plan
  activity: test
  authoring:
    home: repo
  links:
    - id: concourse.prd
      kind: informed_by
    - id: CONTRACT-001
      kind: informed_by
    - id: CONTRACT-002
      kind: informed_by
    - id: CONTRACT-003
      kind: informed_by
    - id: SD-008
      kind: informed_by
    - id: SD-009
      kind: informed_by
---
# Test plan and story traceability

This plan names the tiers, says where each runs, and maps every acceptance
criterion of US-001..US-009 to the test that covers it, or to the gap. It
records what the repository's tests assert. It does not prove live service
behaviour: no cloud account, Access login or production database was used.

Source of the mapping: the `@covers` tags and test titles in `tests/`, the
browser scripts in `scripts/`, and the allocation table in
`../04-build/first-slices-plan.md`. A test counts only when a tag, a title or a
script assertion names the behaviour. Rows marked *gap* have no test.

## Tiers

| Tier | Command | Runs | Scope |
|---|---|---|---|
| Unit and API | `bun run check` (typecheck, lint, boundaries, build, `bun test tests`) | every pull request and push to main | native SQLite store, signed test tokens, contract rules |
| Worker and D1 | `bun run test:workerd` | every pull request and push to main | production Worker bundle and D1 in workerd, indexes, restore and rebuild |
| Batten local profile | `bun run test:batten` (plus the batten application checks) | every pull request and push to main | CONTRACT-001 suite against batten's local host, fabricated identities |
| Browser | `bun run test:browser`, `test:site`, `test:management-browser`, `test:hugo-browser` | tags, weekly, manual dispatch, or a pull request labelled `ci:full` | real Chromium: keyboard, draft retention, mobile, widget and workspace journeys |

`test:hugo-browser` needs `HELIX_PUBLIC` pointing at a built Hugo site and is
not part of CI. Browser journeys use a test-only token adapter; the production
Worker has no token minting or header override.

## Traceability matrix

Legend: **T** automated test named below; **B** browser script (full runs
only); **gap** no test.

| Criterion | Cover | Evidence |
|---|---|---|
| US-001-AC1 | T | `tests/protection.test.ts` challenge requires an Access HTTPS login host |
| US-001-AC2 | T | `tests/protection.test.ts` origin wildcard and custom domain; `tests/publication.test.ts` probes |
| US-001-AC3 | gap | no test that internal content is absent from a build |
| US-001-AC4 | T | `tests/server.test.ts` config has no empty allow-all fallback; `tests/cloudflare.test.ts` profile refusals |
| US-002-AC1 | gap | needs live providers; only Google through Access is assumed |
| US-002-AC2 | T | `tests/server.test.ts` identity is not merged by email |
| US-002-AC3 | T | `tests/server.test.ts` unsigned, expired, wrong audience or issuer, service identities |
| US-002-AC4 | gap | no logout path exists (queue item 28) |
| US-003-AC1 | gap | no read-only tier yet (queue item 27) |
| US-003-AC2 | T | `tests/server.test.ts` site origin and audience isolation; `tests/batten.test.ts` entitlement refusal |
| US-003-AC3 | gap | no permission-change test |
| US-003-AC4 | gap | no revocation test |
| US-004-AC1 | B, partial | `scripts/browser-test.ts` loads the thread on a new page URL and revision; no test moves a resource path while its identity stays |
| US-004-AC2 | T | `tests/server.test.ts` revision context and keyset pagination |
| US-004-AC3 | T | `tests/server.test.ts` site isolation of reads, writes and parents |
| US-005-AC1 | T | `tests/server.test.ts` posts and replies persist without private identity |
| US-005-AC2 | gap | comment editing is not built (queue item 31) |
| US-005-AC3 | B, partial | `scripts/browser-test.ts` draft retained after a lost response; no test for a service rejection |
| US-005-AC4 | T, B | `tests/server.test.ts` retry is one row, changed body conflicts; browser duplicate-recovery check |
| US-006-AC1 | T | `tests/management.test.ts` review writes and both reply and resolve interleavings |
| US-006-AC2 | gap | hide is not built (queue items 24, 25) |
| US-006-AC3 | T, partial | `tests/management.test.ts` role matrix returns 403 on discussion surfaces without the capability; hide is not built |
| US-006-AC4 | gap | export and deletion are not built (queue item 32) |
| US-007-AC1 | B | `scripts/site-browser.ts` and `scripts/hugo-browser.ts`, two site identifiers |
| US-007-AC2 | B | `scripts/site-browser.ts` keyboard, focus and mobile checks |
| US-007-AC3 | B | `scripts/browser-test.ts` signed source text unchanged; `tests/site.test.ts` |
| US-008-AC1..AC4 | gap | FEAT-006 has no contract; unknown routes return 404 |
| US-009-AC1 | T | `tests/feedback.test.ts` private feedback and receipts |
| US-009-AC2 | T, B | `tests/feedback.test.ts` retries commit once; `scripts/site-browser.ts` draft survives reload |
| US-009-AC3 | T | `tests/feedback.test.ts` inbox is bounded and site isolated |
| US-009-AC4 | B | `scripts/site-browser.ts` keyboard focus and mobile overflow |
| every AC5 (accessible journey), US-002..US-008 | partial | only the comment, feedback and workspace journeys have keyboard checks, and only on full runs |

FEAT-008 has no user stories. Its MW-01..MW-06 rules are covered by
`tests/management.test.ts`, `scripts/management-workerd.mjs` (via
`test:workerd`) and `scripts/management-browser.ts`.

## Contract rule tests

| Contract | Tests |
|---|---|
| CONTRACT-001 | `tests/contract.test.ts`, also run on the batten profile |
| CONTRACT-003 reads | `tests/management.test.ts` (cursor, dropped index, invalid parameters, authorization first); `tests/projection.test.ts` (emptied index) |

## Known gaps

Rows marked *gap* above, plus:

- The `@covers` tags name only 8 tests; the matrix relies on titles for the
  rest. Adding tags is a follow-up.
- Accessibility, the widget journeys and MW-06 states run only on full runs.
- No test runs against a live host. Live checks are part of the rollout
  (queue items 44..49).
