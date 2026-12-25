# Owner input — 2026-10-29

## Settled direction

- Name: **Novirhiza Concourse**; repository: `DocumentDrivenDX/concourse`, public.
- Address recurring concerns across UMF microsites and similar publications:
  easy static-content access walls using Microsoft, Google or GitHub login;
  comments first, with potential structured interaction using UMF actions.
- Use a serverless platform. Cloudflare is reasonable; Azure may be considered.
- Inspect and reuse the Entropy Exchange playbooks precedent.
- Bootstrap HELIX and begin discovery and framing. This request does not direct
  an infrastructure deployment or application implementation.

## Accepted planning assumptions

The owner explicitly accepted TypeScript with Bun tooling, Cloudflare as the
first hosting candidate, managed provider login and Playwright browser
verification. Database and UI framework remain open until design.

The proposed ownership split and initial delivery sequence are framing
assumptions: existing infrastructure handles reusable protected publication;
Concourse handles collaboration; UMF handles portable models/action contracts;
site repositories handle content. Start with one site, prove reuse with a second,
then introduce a structured action. These are recommendations carried forward
for review, not claims of existing Concourse behavior.

## Unknowns

First audience/site; account-linking rules; Microsoft account types; permission
and revocation timing; moderation and retention policy; data residency; database;
UI/component owner; operational budget; deployment account/domain;
public-site login experience; production acceptance profile.

## Evidence boundary

The conversation supplies product intent. Repository files supply source
observations. Vendor documentation supplies documented capabilities as retrieved
on 2026-10-29. None proves a live Concourse service. Source hashes and checkout
identities are retained in `sources.json`; full upstream files are not copied.

## Implementation direction — 2026-10-29

The owner authorized building Concourse. Goal one is removing Entropy Exchange
special cases from reusable protected publishing. Goal two is inline comments
on HELIX microsites for logged-in users. Existing domains and infrastructure
resource identities must survive refactoring. Provider coverage beyond the
existing Access configuration remains separately qualified.

## Hosting and deployment direction — 2026-10-29

The owner requested a Batten-hosted Concourse backend plugin on Databricks Apps
and a separate static-content plugin serving a complete publication directory
from a volume behind the Apps proxy. This is a required additional hosting
profile; Batten integration and identity/storage qualification remain design work.

For Cloudflare, the owner selected a Wrangler profile coupled with a very small
reusable Terraform module that can be consumed by Synaptiq infrastructure.
Application deployment must be repeatable and explicitly reviewed. Shared
infrastructure stays with its existing owner; preparing this package does not
authorize applying infrastructure, reading credentials or running migrations.

## Software license — 2026-11-02

The owner selected `MIT OR Apache-2.0`, matching the UMF family. This authorizes
source and package distribution under either license. Production deployment,
secret access and migrations remain separately authorized operations.

## Concourse microsite and feedback — 2026-11-23

The owner authorized building Concourse's own microsite with live section
comments and a feedback widget, using Synaptiq Google login initially. Broader
access remains later work. Public documentation with protected collaboration
is the selected implementation approach. Private feedback and a maintainer
inbox implement the proposed feedback workflow; no automatic external issue
creation or notification is authorized. The existing untracked `microsite/`
Novirhiza landing-page draft is unrelated and must remain untouched.

## Maintainer workspace — 2026-11-23

The owner requested design of a proper backend with search, sort, filters and a
simple dashboard. This authorizes design, not implementation or a deployment.
The owner explicitly selected feedback and discussions together in the first
workspace. A maintainer web application over the existing collaboration API is
the design approach. New/In review/Closed feedback, Open/Resolved discussions,
and one installation per workspace are recommendations for review, not additional
settled owner decisions. Discussion permissions and cross-installation
aggregation must not acquire feedback permissions implicitly.

## Batten host profile, first step — 2026-12-21

The owner approved CB1: the comment API with Concourse's own domain model as a
batten application on batten's local host, passing CONTRACT-001's native tests
through host-neutral ports. The Cloudflare profile stays as it is. Databricks
hosting with feedback and the workspace (CB2) and thread migration (CB3) are not
authorized by this step.

## Alignment answers — 2026-12-25

The owner answered five of the questions in the 2026-12-24 alignment
(`06-iterate/alignment-2026-12-24.md`). Answers are quoted; how they were
applied follows each one.

- Shipped features: "Yes, accept what shipped".
  Applied as: FEAT-001, FEAT-005, FEAT-007 and FEAT-008 accepted; FEAT-002,
  FEAT-003, FEAT-004 and the PRD accepted for the shipped scope, with each
  unbuilt requirement listed as open; FEAT-006 stays draft.
- Hide, edit and export: "Hide next, edit and export later".
  Applied as: comment hiding is the next discussion scope; editing and
  export/retention stay open for later.
- Read-only members: "Build it now".
  Applied as: the read-only tier of US-003-AC1 is queued for design, contract
  and implementation.
- Cloudflare microsite: "Yes, after PR 12 merges".
  Applied as: the HELIX rollout is prepared offline. AGENTS.md still requires
  separate authorization for each production apply, secret access and
  migration, so no live operation runs without the owner's go-ahead.
- Order: "Cloudflare rollout first".
  Applied as: the Cloudflare rollout comes before further batten work.

Not answered, and not decided: which structured action comes first and on which
host (alignment question 5), and whether organization and precedent-site names
may stay in governed documents (alignment question 7).

## Namespace spelling — 2026-12-25

The owner: "We need to pick one. It's a made up word, so check the spelling
based on roots and use that. If inconclusive, use the spelling that's more
embedded and minimizes change risk".

Applied as: the coordinating agent checked the roots, Latin *novus* and Greek
*rhiza*, and chose **Novirhiza**. Prose uses that spelling. Code identifiers that
name batten packages or the stored UMF model id change only after batten
publishes renamed releases.
