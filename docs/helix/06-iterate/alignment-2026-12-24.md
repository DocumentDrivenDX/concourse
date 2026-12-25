---
ddx:
  id: ALIGN-2026-12-24
  type: alignment-report
  activity: iterate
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
---
# Alignment and work queue — 2026-12-24

This is a HELIX `align` of the whole repository at `main` `810943d` (release 0.2.0).

- **Desired state:** the vision, PRD, FEAT-001..008, US-001..009, architecture,
  CONTRACT-001..003, the maintainer-requests schema, SD-008, the first-slices
  plan and the deploy notes.
- **Implementation:** `src/`, `tests/`, `scripts/`, `migrations/`, `infra/`,
  `integrations/`, `site/` and the three workflows. GitHub state was read
  with `gh` on 2026-12-24: merged pull requests #1–#11, open draft #12, and
  an empty issue tracker.

Local evidence came from macOS arm64 with bun 1.4.3. Nothing here proves live
service behaviour. No cloud plan, apply, migration or authenticated production
journey was run.

## Summary

1. **The code is ahead of the specifications.** The comment, feedback and
   maintainer-workspace runtime is built and passes its tests. The PRD and
   FEAT-001..006 are still `draft`, and FEAT-007/008 carry no status. FEAT-004
   still lists edit, hide and export as P0, although CONTRACT-001 excludes them.
2. **CI on main is green** (`gh run list`, 2026-12-24: the 15 most recent main
   runs succeeded; so did draft #12). A bare `bun test tests` without `dist/`
   fails four tests (D1). CI is unaffected because `bun run check` builds first.
3. **Implemented but untested rules.** Several CONTRACT-001 and CONTRACT-003
   rules had no test. One contract rule is not met: an emptied search index
   returns a false zero (A8).
4. **Governance gaps.**
   - `03-test` (test plan) and `06-iterate` (roadmap) were empty until this file.
   - Only FEAT-008 has a solution design (SD-009 arrives with #12), and there
     are no ADRs.
   - There are 8 `@covers` tags, on 7 tests. The test allocation lives only in
     the first-slices plan.
5. **Owner-gated work:**
   - structured actions (FEAT-006) have no contract;
   - the batten profile is in flight as draft #12;
   - the HELIX microsite rollout is not live;
   - multi-provider sign-in, hide and moderation, the read-only member tier,
     and retention and export are specified but deferred without an owner
     decision.

## Findings

### Code behind the specifications

| ID | Class | Finding | Evidence |
|---|---|---|---|
| A1 | INCOMPLETE | FEAT-004 DISC-01 edit, DISC-03 hide and DISC-04 export/retention are P0 but not built. US-005-AC2, US-006-AC2 and US-006-AC4 have no implementation. | `FEAT-004-discussion.md`. Nothing in `src/` or `migrations/` implements them. `release-0.2.0.md:78` records editing and hiding as not implemented; export and retention are recorded nowhere. |
| A2 | INCOMPLETE | US-003-AC1: a read-only member is indistinguishable from a commenter, because site membership grants both read and write. | `src/server/auth.ts`, `config.ts` |
| A3 | BLOCKED | FR-2 / PUB-04 multi-provider sign-in. Only Google through Access is exercised. | US-002-AC1; needs live identity providers |
| A4 | BLOCKED | FEAT-006 / US-008 structured actions have no contract, design or code. Refusal holds only because unknown routes return 404. | `src/server/http.ts` route table |
| A5 | BLOCKED | HELIX microsite adoption. The code is done locally, but there is no live host and no `deploy/cloudflare/helix.json`, and the cross-repository rollout is not applied. | `first-slices-plan.md`, `05-deploy/first-slices.md` |
| A6 | BLOCKED | The batten / Databricks Apps hosting profile, required per owner input. Its first step (CB1 in SD-009: the comment API on batten's local host) is in flight as draft #12. The static-content plugin and later batten steps are not designed. | `owner-input.md`, PR #12 |
| A7 | UNDERSPECIFIED | US-002-AC4 logout and revocation. There is no logout path, and revocation is bounded by token expiry plus the `SITES` rollout. The contract accepts this; the story does not. | CONTRACT-001, US-002 |
| A8 | INCOMPLETE | An emptied (not dropped) `feedback_search` or `comment_search` table makes `admin/<family>/query` and `summary` return 200 with `matchedCount: 0`. CONTRACT-003 forbids that: "never false zero" at :137, with the index rebuildable at :184. A dropped table does return 503, but only through the generic catch. | `src/server/http.ts:34-36`; `src/server/management/d1/reads.ts` has no projection check |

### Specifications behind the code

| ID | Class | Finding | Evidence |
|---|---|---|---|
| B1 | STALE_PLAN | The PRD, FEAT-001..006 and the concerns are `status: draft`. FEAT-007 and FEAT-008 have no status, although 0.2.0 shipped them. | frontmatter |
| B2 | DIVERGENT (documented elsewhere) | CONTRACT-001 lists none of these, and says unknown config members fail closed. CONTRACT-002/003 cover the capabilities, but not `site`. | `src/server/http.ts`, `store.ts`, `config.ts` |
| B3 | UNDERSPECIFIED | No contract states the login return-path allow-list (`/__concourse/admin/` only), the `/admin` → `/admin/` 303, the admin-asset CSP and no-referrer, assets refused with a query string, or an empty feedback anchor stored as `''`. | `http.ts`, `src/server/admin-assets.ts` |
| B4 | DIVERGENT (minor) | The schema gives the cursor the pattern `^[A-Za-z0-9_-]+$`, but the code only bounded its length. | `maintainer-requests.schema.json`, `src/server/management/validation.ts` |
| B5 | UNDERSPECIFIED | FEAT-008 has no user stories; the map points at an "acceptance corpus". | `docs/helix/README.md` |

B2's code-only items are:

- `GET /__concourse/session` returns `canReviewFeedback`, `canManage*` and `site`;
- comments carry `threadId`, and pages carry `threadStates`;
- config accepts `maintainers` and `moderators`.

The login route answers 303 only after authentication. That is not a gap:
Access challenges signed-out visitors at the edge, so the Worker never sees a
signed-out login request. A CONTRACT-001 note would make it explicit (queue
item 9).

### Specified but untested at 810943d

| ID | Rule | Where implemented |
|---|---|---|
| C1 | **CONTRACT-001 on the comments route:** length limits counted in code points; non-UUIDv4 `requestId`; non-JSON content type; `before=0` or negative; 405 for PUT and DELETE; `nosniff` and no `access-control-*`; `sec-fetch-site: cross-site` with a matching origin; 503 with a generic body. The feedback route already tests `sec-fetch-site` (`tests/feedback.test.ts:42`) and the absence of an allow-origin header (`:22`). | `src/shared/validation.ts`, `src/server/http.ts` |
| C2 | **CONTRACT-001 config:** an HTTP origin, an HTTP issuer, an issuer outside `*.cloudflareaccess.com`, an issuer with a path | `src/server/config.ts` |
| C3 | **CONTRACT-003:** a missing search index returns 503 on reads | generic catch at `src/server/http.ts:34-36`; there is no index check in `management/d1/*` (see A8) |
| C4 | **CONTRACT-003:** unknown parameters on the detail and replies GETs, and bad ids, return 400. History is already tested at `tests/management.test.ts:157`. Authorization precedes validation (CONTRACT-003:44). | `src/server/management/application.ts` |
| C5 | US-001-AC3: internal content is absent from the build. US-003-AC3/AC4: permission change and revocation. | none |
| C6 | Accessibility (every AC5 row), the FB-02/FB-04 widget, MW-06 states and EMB-02/03 run only in the Playwright scripts. Those run on tags, weekly or with `ci:full`, not on every PR. | `scripts/*-browser.ts` |
| C7 | No `@covers` tags for US-007, US-008 or US-009, and no story-to-test matrix | `tests/` |

### Broken or stale

| ID | Finding | Evidence |
|---|---|---|
| D1 | A bare `bun test tests` without `dist/` fails four tests. `bun run check` builds first, so CI passes. | `tests/site.test.ts`, `tests/cloudflare.test.ts`, `tests/helpers.ts:42` |
| D2 | The two Cloudflare release tests depend on `dist/worker.js` (part of D1). No timeout problem is established. | `scripts/cloudflare/release.ts:31` |
| D3 | `first-slices-plan.md` cites `evidence/first-slices.json`, which e1ac455 (#8) removed. | `docs/helix/04-build/first-slices-plan.md` |
| D4 | `sources.json` records personal absolute checkout paths. | `docs/helix/00-discover/sources.json` |
| D5 | Stale pins and actions, listed below the table. | `package.json`, `.github/workflows/*`, `wrangler.jsonc` |
| D6 | The `helix:source` digests in `site/*.html` are current but maintained by hand, with no update script. Any edit to a pinned source fails `bun test` until the digest is refreshed and the page is re-reviewed. | `tests/site.test.ts` |

D1's four failing tests:

- the site manifest test, which needs `dist/site/build.json`;
- both release tests, which need `dist/worker.js`;
- the management role matrix: the fixture turns a missing
  `dist/admin-assets.json` into `{}`, so `admin/` returns 404.

D2's timings with `dist/` present: the release-approval test takes 0.5–1 s even
on a loaded host. Only the Wrangler dry-run takes several seconds, and it
already has a 30 s timeout.

D5's stale pins, current → latest on 2026-12-24:

- typescript 7.0.2 → 7.1.2
- wrangler 4.156.0 → 4.177.0
- miniflare 4 → 5 (major)
- `@cloudflare/workers-types`, `@types/bun`
- Playwright 1.64.1 → 1.66.1
- Biome 2.6.4 → 2.6.12
- jose 6.2.14 → 6.3.1
- bun 1.4.3 → 1.5.0, pinned through `bun-version:` in the three workflows

D5's stale actions:

- `checkout`, `setup-node` and `upload-artifact` are at v4 (latest v7);
- `download-artifact` is at v4 (latest v8);
- `setup-opentofu` is at v1 (latest v2).

`compatibility_date` is 2026-08-06.

D6's pinned sources include `http.ts`, `config.ts`, `auth.ts`,
`management/application.ts`, `scripts/cloudflare/release.ts`, `architecture.md`,
CONTRACT-002/003, FEAT-005/007/008 and `05-deploy/first-slices.md`.

### Simplification (advisory)

- The test allocation is duplicated between the first-slices plan table and
  test-file prose. A single `03-test` plan would replace both.

## In-flight work to avoid

Draft #12 (batten CB1) is in flight. It touches:

- `.github/workflows/test.yml`, `.gitignore`, `package.json` (scripts block end)
- `README.md`, `docs/helix/README.md`, `owner-input.md`, `architecture.md`
- the new `docs/helix/02-design/solution-designs/SD-009-batten-host-profile.md`
- `site/index.html`, `site/hosting.html`
- `src/server/{http,ports,store}.ts`, `src/server/batten/*`
- `scripts/{batten-test,check-boundaries}.ts`
- `tests/{helpers,server,batten,protection}.test.ts`
- `hosts/batten/**`

Its batten job runs `bun test tests/server.test.ts tests/batten.test.ts`
without a build, so test helpers must not require `dist/` globally.

## Ranked queue

Status: **ready** means unambiguous, with no owner decision needed.

| # | Slice | Closes | Proof | Size | Model | Depends on | Files | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | CONTRACT-001 rule tests | C1, C2 | new tests pass; a UTF-16 length mutation fails them | S | Sonnet | — | `tests/contract.test.ts` (new; reads `tests/helpers.ts`) | #14. Adopt `f.count` if #12 lands first. |
| 2 | CONTRACT-003 read-path tests: a dropped index returns 503; bad parameters and ids return 400; authorization precedes validation; error bodies and headers | C3, C4 | new tests in `bun run check` | S | Sonnet | — | `tests/management.test.ts` | #15 |
| 3 | Fresh-checkout determinism | D1, D2 | a clean `bun test tests` fails every dist-dependent test with the build instruction; `bun run test` builds first | XS | Sonnet | — | `package.json` (`test` line), `tests/built.ts`, `tests/{site,cloudflare,management}.test.ts` | #16 |
| 4 | Docs drift: pin the removed evidence commit; role-based locators and names | D3, D4 | grep shows no personal path or organization name in the changed files | XS | Sonnet | — | `first-slices-plan.md`, `sources.json` | #17 |
| 5 | This alignment and queue | — | review | XS | Opus | — | this file | #13 |
| 6 | Story test plan and traceability matrix; `@covers` tags on test files #12 does not edit | C7, simplification | every US AC maps to a test, a script or "deferred/blocked" | M | Sonnet | #14–#16 merged | `docs/helix/03-test/test-plan.md` (new), `tests/{feedback,management,cloudflare,publication,contract}.test.ts` | after #14–#16 |
| 7 | GitHub Actions bumps in the non-`test.yml` workflows | D5 (actions) | microsite build green on the PR; the release workflow is dispatch-only, so its first manual run is the proof | XS | Sonnet | — | `.github/workflows/site.yml`, `cloudflare-release.yml` | #18 |
| 8 | Dev-tool pin bumps (patch and minor: Biome, Playwright, TypeScript, workers-types, `@types/bun`, jose, bun 1.5.0) plus the `test.yml` actions, including `download-artifact` v8 | D5 | `bun run check`, `test:workerd` and the full browser suite (`ci:full`) green | S | Sonnet | #12 merged | `package.json`, `bun.lock`, `.github/workflows/*` | after #12 |
| 9 | CONTRACT-001 errata | B2, B3 | the contract text matches the code; no code change | S | Opus | #12 merged | `CONTRACT-001-first-slices.md` | after #12. Changes a contract, so needs owner review. |
| 10 | Enforce the cursor pattern from the schema | B4 | a malformed cursor fails at validation; a negative control fails without the fix | XS | Sonnet | — | `src/server/management/validation.ts`, `tests/management.test.ts` | #19 |
| 11 | wrangler, miniflare 5 and `compatibility_date` upgrade | D5 | `test:workerd`, the full browser suite and a release dry-run | M | Opus | 8 | `package.json`, `bun.lock`, `wrangler.jsonc`, `scripts/workerd-test.mjs` | after 8 |
| 12 | Digest refresh helper that rewrites the `helix:source` sha256 values; review markers stay human | D6 | `bun test` passes after editing a pinned source and running the helper | S | Sonnet | #12 merged | `scripts/site-digests.ts` (new), `package.json` | after #12 |
| 13 | Solution designs or a design-coverage map for FEAT-001..007; FEAT-008 stories | B5, governance | HELIX validate | M | Opus | Q1 | `docs/helix/02-design/solution-designs/*`, `docs/helix/01-frame/user-stories/*` | after Q1 |
| 14 | FEAT-004 scope split for edit, hide and export | A1 | the FEAT text matches the contract | S | Opus | Q2 | `FEAT-004-discussion.md`, US-005, US-006 | after Q2 |
| 15 | Hide and moderation, the read-only tier, logout | A1, A2, A7 | new contract rules, then tests | L | Opus | Q2, Q3 | `src/server/*`, migrations | after Q2/Q3 |
| 16 | Structured actions (shape depends on Q5) | A4 | contract and qualification tests | L | Opus | Q5 | new | after Q5 |
| 17 | Projection guard: detect an emptied or stale search projection and return 503 instead of a zero count | A8 | a test empties each FTS table and expects 503; the existing query tests still pass | S | Opus | #15 merged (same test file) | `src/server/management/d1/reads.ts`, `tests/management.test.ts` | ready after #15 |
| 18 | Cursor follow-ups: match the pattern on the raw string, because `text()` trims first and `' abc'` still passes; add an HTTP-level malformed-cursor 400 with an `{error}` body | B4 | added test cases | XS | Sonnet | #19 merged | `src/server/management/validation.ts`, `tests/management.test.ts` | ready after #19 |
| 19 | Organization and precedent-site names in governed documents | naming | grep | S | Sonnet | Q7 | README, owner-input, PRD, FEAT-005/007/008, US-009, CONTRACT-001, `05-deploy/*` | after Q7 |

## Stack decisions and assumptions

These come with this assignment from decisions made elsewhere in the stack. They
are not recorded in this repository's governing artifacts:

- UMF is pure functions over one shared Rust core, with one interface per
  language. The TypeScript interface is WebAssembly. Execution belongs to the
  host.
- The batten backend is Python only, with no Node on any host.

Queue item 16 and owner questions 5 and 6 rely on them. Until an owner or ADR
records them here, treat them as planning assumptions.

## Owner questions

Questions 1, 2, 3, 4 and 6 were answered on 2026-12-25; the quoted answers are
in `00-discover/owner-input.md`. Questions 5 and 7 remain open.

1. **Accept the shipped scope?** FEAT-001..005, 007 and 008 and the PRD are
   draft or unmarked, but 0.2.0 shipped them.
   *Recommendation:* mark them accepted for the built slices and keep FEAT-006
   as draft.
2. **Edit, hide and export in FEAT-004:** they are P0 in the feature but
   excluded by CONTRACT-001.
   *Recommendation:* move edit and export to a later scope, and make hide (for
   moderators, enforced on the server) the next discussion feature.
3. **Read-only members (US-003-AC1):** build a read-only tier or drop the
   criterion?
   *Recommendation:* defer it, and record membership as read-and-comment until
   a site asks for read-only.
4. **HELIX microsite rollout:** authorize the infrastructure apply, the D1
   migration and a live signed-in journey for the HELIX host?
   *Recommendation:* yes, as one reviewed operation after #12 merges, so the
   release bundle includes the port refactor.
5. **Structured actions (FEAT-006):** which UMF action comes first, and on
   which host?
   *Recommendation:* wait until UMF publishes action declarations through its
   TypeScript interface. Concourse then acts as the executing host for that
   interface and adds no parallel implementation.
6. **Batten order:** after CB1 (#12), does the next batten step come before the
   HELIX Cloudflare rollout? That step would be the static-content plugin plus
   feedback and the workspace on batten.
   *Recommendation:* finish the Cloudflare rollout first, since it is closest to
   live.
7. **Names in governed documents:** may the precedent site's name and the
   organization's name remain in the governed documents and AGENTS.md?
   *Recommendation:* replace them with roles everywhere except owner-input
   provenance, in one docs pull request (queue item 19). AGENTS.md stays as the
   owner wrote it.
