---
ddx:
  id: SD-009
  type: solution-design
  activity: design
  authoring:
    home: repo
  links:
    - id: FEAT-004
      kind: informed_by
    - id: concourse.architecture
      kind: informed_by
    - id: CONTRACT-001
      kind: informed_by
    - id: SD-008
      kind: informed_by
---

# SD-009 — Batten host profile, first slice (CB1)

**Status**: proposed. **Feature**: FEAT-004 (discussion). **Contract**: CONTRACT-001,
unchanged.

## Scope

The owner asked for a batten-hosted Concourse backend as an additional hosting
profile (owner input, 2026-10-29) and approved its first step, CB1, on 2026-12-21.
CB1 moves the comment API's domain model into a batten application on batten's
**local** host. CONTRACT-001's existing native tests run against it through
Concourse's host-neutral ports. The question CB1 answers is whether batten's identity,
retry receipts and entitlements cover CONTRACT-001 without changing the contract.

Out of scope: feedback and the maintainer workspace (CONTRACT-002/003) and running
on Databricks (CB2), and moving existing threads from D1 (CB3). The Cloudflare
profile keeps its behavior, wiring and tests.

Batten source basis: `DocumentDrivenDX/batten` main at `501e4d8b`, package version
0.1.0a4, read from a fresh clone. Batten is not on a package index, so
`hosts/batten/pyproject.toml` pins that commit, and `uv.lock` pins everything else.
The developer guide (hosting, entitlements), CONTRACT-012 (local operation host) and
CONTRACT-035 (resource entitlements) are the batten documents this design relies on.

## Module layout

| Path | Language | Responsibility | Depends on |
|---|---|---|---|
| `src/server/ports.ts` | TypeScript | `CommentRepository`, the host-neutral comment port | `src/shared` |
| `src/server/store.ts` | TypeScript | D1 implementation of the port (unchanged SQL) | ports, D1 types |
| `src/server/batten/comments.ts` | TypeScript | `BattenComments`: the port over batten's local operation API | ports, `src/shared` only (boundary-checked) |
| `hosts/batten/src/concourse_batten/model.py` | Python | Builds the portable UMF model `concourse.umf.json` (checked for drift) | none |
| `hosts/batten/src/concourse_batten/comments.py` | Python | `CommentOperations`, the batten `Execution`: CONTRACT-001 rules over batten's table port | `batten.contracts`, `batten.tables` |
| `hosts/batten/src/concourse_batten/local.py` | Python | Local host composition and `concourse-batten init/serve` | `batten.hosting.local` |
| `scripts/batten-test.ts` | TypeScript | Starts a fresh local host and runs the CONTRACT-001 suite against it | `uv`, Bun |

`bun run check:boundaries` refuses any import from `src/server/batten/` other than
the port and shared types, and refuses runtime dependencies there. The HTTP
application (`src/server/http.ts`) now depends on the port, not on the D1 class.

## What runs where

```text
browser or test ─▶ Concourse HTTP application (TypeScript, http.ts handle)
                     ├─ authenticate port: Access JWT verifier (unchanged)
                     └─ comment port ──▶ BattenComments ──loopback HTTP──▶ batten local host (Python)
                                                                           ├─ identity: local session
                                                                           ├─ admission, roles, entitlements, audit
                                                                           └─ CommentOperations ──▶ UMF tables
                                                                                                    on pgserver PostgreSQL 18
```

In CB1 the Concourse HTTP application remains the front. It verifies the person,
derives the site from the request host and checks site membership exactly as in the
Cloudflare profile. The adapter then calls the batten operation as that person. The
batten host checks the operation, the person's `site` entitlement and the row policy
again, and records the call.

**Identity in CB1 is a development stub.** The adapter maps a verified Concourse
subject (`issuer|sub`) to a fabricated local batten actor and signs in through
`POST /api/local-session`, which batten allows only on loopback. An unmapped subject
is refused with 403. This is not a production path. In CB2 the person comes from the
Databricks Apps identity that batten resolves itself.

## Mapping batten primitives to the ports

| CONTRACT-001 concept | D1 profile | Batten local profile |
|---|---|---|
| Canonical comment rows | `comments` table, migration 0001 | UMF `comments` table. Row policy: a person inserts only as owner of `subject`; no update or delete; the batch role has no access |
| Author subject | Verified `issuer|sub` stored by the Worker | `currentPrincipal`, set by batten; never an input |
| Author label | Signed display name | The person's label in the host profile, applied by `CommentOperations`; never an input |
| Site membership | Email/domain lists per site | Same check in the HTTP application, then entitlement kind `site` with actions `read` and `comment`. `locate_site` answers from the installation's configured sites. Grants come from the host profile as one seed set; a `deny` row wins |
| Retry key (site + subject + `requestId`) | `UNIQUE(site, subject, request_id)` and stored payload | Batten caller-key receipts (`replay: caller-key-required`), scoped per person. Adapter key: the first 128 bits of SHA-256(site, `requestId`) |
| Replay returns the original comment | Select by key | Comment id is a stable function of (site, subject, `requestId`). A `recovered` receipt is followed by a read of that id |
| Changed payload under the same key returns 409 | Payload comparison | Batten reports this as `BUSY`. `CommentOperations` reads the row for that key and compares the stored payload: a match is a replay, a difference is 409, and no row is 503 |
| Parent in the same site/resource/anchor | `INSERT … WHERE EXISTS` | Composite foreign key `(parent_id, site, resource, anchor)` to the comment's `context` key. A violation is a 404 after a read confirms the parent is absent |
| Keyset pages of 50, oldest to newest | `id < before`, sequence order | Ordered by `created_at` (database clock), then id. `before` is still a comment id; its row supplies the position. An unknown cursor is 400 |
| Audit | Not provided | Batten's durable audit frames for each call, with `resource_kind=site`, `resource_id` and the `comment_resource` attribute. CB1 tests do not inspect the audit store |

### Differences a client can see

- **Identifiers** are positive safe integers but not a sequence. The D1 profile's
  ids are 1, 2, 3 and so on. Nothing in CONTRACT-001 depends on the order of ids.
  One pagination assertion checks the exact value 6 only on the native profile.
- **Thread state.** The D1 list response also carries CONTRACT-003 `threadStates`
  and `threadId`. The batten profile omits them until CB2 brings the workspace
  projections. Both fields are optional in the shared types.
- `createdAt` comes from the database clock instead of the Worker clock. It has the
  same ISO 8601 millisecond shape.
- **Page cursor.** On the batten profile, `before` must name an existing comment
  on the same site, resource and anchor; any other value is 400 `Invalid cursor`
  (`comments.py`, list handler). The D1 profile accepts any safe positive integer
  and returns the rows below it. Cursors taken from a previous `next` behave the
  same on both profiles. CONTRACT-001 calls `before` a numeric row cursor and
  does not say which of the two is required.

## Verification

- `bun run test:batten` initializes a fresh local store and starts the host, then
  runs `tests/server.test.ts` with `CONCOURSE_HOST=batten`. That file holds the
  CONTRACT-001 native tests. It also runs `tests/batten.test.ts`. One store serves
  the whole run, so each fixture gets its own site partitions.
- `tests/batten.test.ts` (batten only):
  - a verified member without a grant is refused;
  - a `deny` row beats a group grant;
  - an unmapped subject is refused;
  - one `requestId` on two sites stores two comments;
  - direct operation calls with `author` or `subject` inputs, without a key, or for an
    unconfigured site are refused.
- `uv run pytest` in `hosts/batten`: model drift, fail-closed profiles, input bounds,
  stable ids and the resolve query.
- The Cloudflare tier (`bun run check`, `bun run test:workerd`) is unchanged and
  still passes.

## Not proven by CB1

- Any Databricks Apps, Lakebase or forwarded-identity behavior. Local identities
  are loopback stubs.
- Feedback, the maintainer workspace, search projections and thread state on batten.
- Migration of D1 threads and the mapping of Access subjects to batten people.
- That the batten audit record holds the expected frames: the host writes them,
  but no test reads them back.
- Concurrency beyond the suite's three-way concurrent replay.
- Any UMF action-execution or transaction-profile qualification.

## Batten and UMF gaps found

| Gap | Effect in CB1 | Request |
|---|---|---|
| Generated identity columns are refused at install (`umf-access` raises `identity-privileges-unqualified`: identity sequences are unqualified for privilege verification) | No sequence ids; stable ids are derived from the retry key instead | Qualify `generated: identity` columns in local and Lakebase installs, including sequence privileges for the person role |
| A retry key reused with other inputs is reported as `BUSY`, which batten maps to `unavailable` | The application reads its own row to tell a conflict from an outage | Return a definite, non-retryable code (for example `KEY_REUSED`) when a stored receipt's invocation digest differs |
| Unique and foreign-key violations are both `CONFLICT` | A parent check needs an extra read | Report which constraint failed, or a separate code for foreign keys |
| A `recovered` receipt carries no `returning` rows | Replay needs a read by id | Return the original response, whose digest is already in the receipt, or its rows |
| `result: many` treats `maxRows` as a bound that fails the read, and timestamps cannot be key components, so a page ordered by time needs `result: page` on the primary key | Works; the order and the page cursor are separate | Document it, or allow a limit without a cursor key |

## Open decisions for CB2

- Who serves `/__concourse/*` on Databricks: the TypeScript HTTP application next to
  the batten host, or batten routes in Python with the TypeScript validators kept as
  the contract tests. Each has consequences for identity, and they need owner review.
- How Access subjects map to batten people for existing threads (CB3).
- Whether site grants live in a seed set, in an administration operation, or in the
  identity directory (CONTRACT-036).
