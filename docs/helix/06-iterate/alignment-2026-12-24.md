# Alignment and work queue — 2026-12-24

HELIX `align` of the whole repository at `main` `810943d` (release 0.2.0).
Desired state: vision, PRD, FEAT-001..008, US-001..009, architecture,
CONTRACT-001..003, the maintainer-requests schema, SD-008, the first-slices plan
and the deploy notes. Implementation: `src/`, `tests/`, `scripts/`, `migrations/`,
`infra/`, `integrations/`, `site/`, the three workflows, the merged pull requests
#1–#11, the open draft #12 and the issue tracker, which has no issues.

Evidence was gathered locally on macOS arm64 with bun 1.4.3. Nothing here proves
live service behaviour. No cloud plan, apply, migration or authenticated
production journey was run.

## Summary

1. The code is ahead of the specifications. The comment, feedback and
   maintainer-workspace runtime is built and passes its tests, but every
   feature, the PRD and the concerns are still `draft`. FEAT-004 still lists
   edit, hide and export as P0, although CONTRACT-001 excludes them.
2. Main CI is green: all 15 recent runs passed, and so does open draft #12. A
   fresh `bun test tests` is order-dependent, though: it needs `dist/` from
   `bun run build` and `bun scripts/site.ts`. One Cloudflare release test can
   hit the 5 s default timeout.
3. Many CONTRACT-001 and CONTRACT-003 rules are implemented but untested.
   Examples are field limits, non-JSON bodies, `before=0`, 405, `nosniff` and
   no CORS, `sec-fetch-site: cross-site`, config issuer and origin checks, a 503
   when an index is missing, and unknown parameters on detail routes.
4. Governance gaps:
   - `03-test` (test plan) and `06-iterate` (roadmap) were empty until this file.
   - Only FEAT-008 has a solution design, and there are no ADRs.
   - Only 7 `@covers` tags exist.
   - The test allocation lives only in the first-slices plan.
5. Owner-gated work:
   - FEAT-006 structured actions has no contract.
   - The batten profile is in flight in draft #12.
   - The HELIX microsite rollout is not live.
   - Multi-provider sign-in, hide/moderation, the read-only member tier and
     retention/export are specified but deferred without an owner decision.

## Findings

### Code behind the specifications

| ID | Class | Finding | Evidence |
|---|---|---|---|
| A1 | INCOMPLETE | FEAT-004 DISC-01 edit, DISC-03 hide and DISC-04 export/retention are P0 but not built. US-005-AC2, US-006-AC2 and US-006-AC4 have no implementation. | `FEAT-004-discussion.md`; no matches in `src/` or `migrations/`; `release-0.2.0.md` lists them as not built |
| A2 | INCOMPLETE | US-003-AC1: a read-only member cannot be distinguished from a commenter. Site membership grants both read and write. | `src/server/auth.ts`, `config.ts` |
| A3 | BLOCKED | FR-2 / PUB-04 multi-provider sign-in. Only Google through Access is exercised. | US-002-AC1; needs live identity providers |
| A4 | BLOCKED | FEAT-006 / US-008 structured actions: no contract, design or code. Refusal holds only because unknown routes return 404. | `src/server/http.ts` route table |
| A5 | BLOCKED | HELIX microsite adoption: the code is done locally, but there is no live host, no `deploy/cloudflare/helix.json`, and the cross-repository rollout is not applied. | `first-slices-plan.md`, `05-deploy/first-slices.md` |
| A6 | BLOCKED | The batten / Databricks Apps hosting profile is a required profile per owner input. CB1 is in flight as draft #12; the static-content plugin is not started. | `owner-input.md`, PR #12 |
| A7 | UNDERSPECIFIED | US-002-AC4 logout and revocation: there is no logout path, and revocation is bounded by token expiry plus the `SITES` rollout. The contract accepts this; the story does not. | CONTRACT-001, US-002 |

### Specifications behind the code

| ID | Class | Finding | Evidence |
|---|---|---|---|
| B1 | STALE_PLAN | The PRD, FEAT-001..006 and the concerns are `status: draft`. FEAT-007 and FEAT-008 have no status, although 0.2.0 shipped them. | frontmatter |
| B2 | DIVERGENT (documented elsewhere) | `GET /__concourse/session` returns `canReviewFeedback`, `canManage*` and `site`. Comments carry `threadId`, pages carry `threadStates`, and config accepts `maintainers` and `moderators`. CONTRACT-001 lists none of these and says unknown config members fail closed. CONTRACT-002/003 cover the capabilities but not `site`. | `src/server/http.ts`, `store.ts`, `config.ts` |
| B3 | UNDERSPECIFIED | Login return-path allow-list (`/__concourse/admin/` only), the `/admin` → `/admin/` 303, admin-asset CSP and no-referrer, assets refused with a query string, and an empty feedback anchor stored as `''`. None is in a contract. | `http.ts`, `src/server/admin-assets.ts` |
| B4 | DIVERGENT (minor) | The schema gives the cursor the pattern `^[A-Za-z0-9_-]+$`; the code only bounds length, so a malformed cursor fails later with a different error. | `maintainer-requests.schema.json`, `src/server/management/validation.ts` |
| B5 | UNDERSPECIFIED | FEAT-008 has no user stories; the map points at an "acceptance corpus". | `docs/helix/README.md` |

The login route answers 303 only after authentication. This is not a gap:
Access challenges signed-out visitors at the edge, so the Worker never sees a
signed-out login request. A CONTRACT-001 note would make that explicit (C-queue
item 9).

### Specified but untested

| ID | Rule | Where implemented |
|---|---|---|
| C1 | CONTRACT-001: resource, anchor and revision length limits; non-UUIDv4 `requestId`; non-JSON content type; `before=0` or negative; 405 for PUT and DELETE; `nosniff` and no `access-control-*`; `sec-fetch-site: cross-site` with a matching origin; 503 with a generic body | `src/shared/validation.ts`, `src/server/http.ts` |
| C2 | CONTRACT-001 config: HTTP origin, HTTP issuer, an issuer outside `*.cloudflareaccess.com`, an issuer with a path | `src/server/config.ts` |
| C3 | CONTRACT-003: a missing search index returns 503 on reads, never a false zero | `src/server/management/d1/*` |
| C4 | CONTRACT-003: unknown parameters and bad ids on the detail, history and replies GETs return 400 | `src/server/management/application.ts` |
| C5 | US-001-AC3 internal content absent from the build; US-003-AC3/AC4 permission change and revocation | none |
| C6 | Accessibility (all AC5 rows), FB-02/FB-04 widget, MW-06 states and EMB-02/03 run only in the Playwright scripts. Those run on tags, weekly or with `ci:full`, not on every PR. | `scripts/*-browser.ts` |
| C7 | No `@covers` tags for US-007, US-008 or US-009; no story-to-test matrix | `tests/` |

### Broken or stale

| ID | Finding | Evidence |
|---|---|---|
| D1 | `bun test tests` on a fresh checkout fails `tests/site.test.ts` with a raw read error unless `bun scripts/site.ts` has run. `bun run check` orders the steps, so CI passes. | `tests/site.test.ts` |
| D2 | The `release approval` test in `tests/cloudflare.test.ts` runs close to the 5 s default timeout. It failed once in a full local run and took 16 s on its own. | local run |
| D3 | `first-slices-plan.md` cites `evidence/first-slices.json`, which was removed in #8. | `docs/helix/04-build/first-slices-plan.md` |
| D4 | `sources.json` records personal absolute checkout paths. | `docs/helix/00-discover/sources.json` |
| D5 | Stale pins: typescript 7.0.2 → 7.1.2, wrangler 4.156.0 → 4.177.0, miniflare 4 → 5 (major), workers-types, Playwright 1.64.1 → 1.66.1, Biome 2.6.4 → 2.6.12, `@types/bun`, jose 6.2.14 → 6.3.1, bun 1.4.3 → 1.5.0. The actions `checkout`, `setup-node` and `upload-artifact` are at v4 (latest v7); `download-artifact` is at v4 (latest v8); `setup-opentofu` is at v1 (latest v2). `compatibility_date` is 2026-08-06. | `package.json`, `.github/workflows/*`, `wrangler.jsonc` |
| D6 | The `helix:source` digests in `site/*.html` are current but maintained by hand, with no update script. Any edit to a pinned source (`http.ts`, `config.ts`, `auth.ts`, `management/application.ts`, `architecture.md`, CONTRACT-002/003, FEAT-005/007/008, `05-deploy/first-slices.md`, …) fails `bun test` until the digest is refreshed and the page is re-reviewed. | `tests/site.test.ts` |

### Simplification (advisory)

- The test allocation is duplicated between the first-slices plan table and
  test-file prose. A single `03-test` plan would replace both.

## In-flight work to avoid

Draft #12 (`easel/batten-cb1`) is not this session's. It touches:

- `.github/workflows/test.yml`, `.gitignore`, `package.json`
- `README.md`, `docs/helix/README.md`, `owner-input.md`, `architecture.md`
- `site/index.html`, `site/hosting.html`
- `src/server/{http,ports,store}.ts`, `src/server/batten/*`
- `scripts/{batten-test,check-boundaries}.ts`
- `tests/{helpers,server,batten,protection}.test.ts`
- `hosts/batten/**`

Queue items below avoid those files until #12 merges.

## Ranked queue

Status: **ready** means unambiguous, no owner decision and no collision with #12.

| # | Slice | Closes | Proof | Size | Model | Depends on | Files | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | CONTRACT-001 rule tests in a new test file | C1, C2 | new tests pass against the current code under `bun run check` | S | Sonnet | — | `tests/contract.test.ts` (new; reads `tests/helpers.ts`) | ready |
| 2 | CONTRACT-003 read-path tests: a missing index returns 503; unknown parameters and bad ids return 400 | C3, C4 | new tests in `bun run check`; a fix only if one fails and the file is not site-pinned | S | Sonnet | — | `tests/management.test.ts` | ready |
| 3 | Deterministic test bootstrap: the site test fails with a clear "run the build" message; explicit timeout on the release test | D1, D2 | `bun test tests` on a clean `dist/` reports the instruction; full suite green | XS | Sonnet | — | `tests/site.test.ts`, `tests/cloudflare.test.ts` | ready |
| 4 | Docs drift: remove the dangling evidence reference; replace personal checkout paths with role-based locators | D3, D4 | grep shows no `evidence/first-slices.json` and no `/Users/`; `bun run check` green | XS | Sonnet | — | `docs/helix/04-build/first-slices-plan.md`, `docs/helix/00-discover/sources.json` | ready |
| 5 | This alignment and queue file | — | review | XS | Opus | — | `docs/helix/06-iterate/alignment-2026-12-24.md` | ready |
| 6 | Story test plan and traceability matrix in `03-test`; add `@covers` tags to non-#12 test files | C7, simplification | every US AC maps to a test, a script, or "deferred/blocked" | M | Sonnet | 1–3 merged | `docs/helix/03-test/test-plan.md` (new), `tests/{feedback,management,cloudflare,publication}.test.ts` | ready after 1–3 |
| 7 | Bump the GitHub Actions in non-`test.yml` workflows | D5 (actions) | microsite build green on the PR; release workflow is dispatch-only, so not proven before use | XS | Sonnet | — | `.github/workflows/site.yml`, `.github/workflows/cloudflare-release.yml` | ready (held to stay within five PRs) |
| 8 | Patch and minor dev-tool pin bumps (Biome, Playwright, TypeScript, workers-types, `@types/bun`, jose, bun 1.5.0) plus the `test.yml` actions | D5 | `bun run check`, `test:workerd` and full browser suite (`ci:full`) green | S | Sonnet | #12 merged | `package.json`, `bun.lock`, `.bun-version`, `.github/workflows/*` | after #12 |
| 9 | CONTRACT-001 errata: session extras, `threadId`/`threadStates`, `maintainers`/`moderators` by reference to CONTRACT-002/003; login-behind-Access note | B2, B3 | contract text matches code; no code change | S | Opus | #12 merged (#12 edits `http.ts`) | `docs/helix/02-design/contracts/CONTRACT-001-first-slices.md` | after #12; changes a contract, so needs owner review |
| 10 | Cursor pattern enforcement per schema | B4 | test with a malformed cursor returns 400 at validation | XS | Sonnet | — | `src/server/management/validation.ts`, `tests/management.test.ts` | ready next (after 2, same test file) |
| 11 | wrangler, miniflare 5 and `compatibility_date` upgrade | D5 | `test:workerd`, full browser suite, release dry-run | M | Opus | 8 | `package.json`, `bun.lock`, `wrangler.jsonc`, `scripts/workerd-test.mjs` | after 8 |
| 12 | Digest refresh helper that rewrites `helix:source` sha256 values (review markers stay human) | D6 | `bun test` passes after editing a pinned source and running the helper | S | Sonnet | — | `scripts/site-digests.ts` (new), `package.json` | after #12 (`package.json`) |
| 13 | Solution designs or a design-coverage map for FEAT-001..007; FEAT-008 stories | B5, governance | HELIX validate | M | Opus | Q1 | `docs/helix/02-design/solution-designs/*`, `docs/helix/01-frame/user-stories/*` | after Q1 |
| 14 | FEAT-004 scope split (edit, hide, export) | A1 | FEAT text matches the contract | S | Opus | Q2 | `FEAT-004-discussion.md`, US-005, US-006 | after Q2 |
| 15 | Hide/moderation, read-only tier, logout | A1, A2, A7 | new contract rules, then tests | L | Opus | Q2, Q3 | `src/server/*`, migrations | after Q2/Q3 |
| 16 | Structured actions over the UMF TypeScript (WebAssembly) interface | A4 | contract and qualification tests | L | Opus | Q5 | new | after Q5 |

## Owner questions

1. **Accept the shipped scope?** FEAT-001..005, 007 and 008 and the PRD are
   `draft`, but 0.2.0 shipped them.
   *Recommendation:* mark them accepted for the built slices and keep FEAT-006
   as draft.
2. **Edit, hide and export in FEAT-004:** they are P0 in the feature but
   excluded by CONTRACT-001.
   *Recommendation:* move edit and export to a later scope, and make hide (for
   moderators, with server-side enforcement) the next discussion feature.
3. **Read-only members (US-003-AC1):** build a read-only tier or drop the
   criterion?
   *Recommendation:* defer it. Record membership as read-and-comment until a
   site asks for read-only.
4. **HELIX microsite rollout:** authorize the infrastructure apply, the D1
   migration and a live signed-in journey for the HELIX host?
   *Recommendation:* yes, as one reviewed operation after #12 merges, so the
   release bundle includes the port refactor.
5. **Structured actions (FEAT-006):** which UMF action comes first, and on
   which host?
   *Recommendation:* wait until UMF publishes action declarations through its
   TypeScript WebAssembly interface. Concourse consumes that interface as the
   executing host and does not add a parallel implementation.
6. **Batten priority:** after CB1 (#12), does the static-content plugin and
   feedback/workspace on batten come before the HELIX Cloudflare rollout?
   *Recommendation:* finish the Cloudflare rollout first, since it is closest
   to live, then batten CB2. The batten host stays Python-only.
