# Successor application acceptance evidence — 2026-12-06

Status: **teacher-business parity inventory complete; inactive schema candidate, not release acceptance**.

The reviewed application implementation at `3f15748d6f930a70742f7a14954f4410ee062309`
passed the following independent disposable checks. The two remaining invoice
route families can therefore be promoted using actual authenticated behavior,
not catalogue counts or a change to the test gate.

| Exact-head evidence | Result |
| --- | --- |
| [Targeted fresh successor, including SQL, HTTP, browser/MCP and independent restore](https://github.com/itshak/ChessCoachPal/actions/runs/47668470405/job/146141782172) | 163/163 browser tests; independent restore passed |
| [Full fresh successor regression](https://github.com/itshak/ChessCoachPal/actions/runs/47668470405/job/146141782357) | 494/495; only the still-partial registry assertion failed |
| [Full E2E smoke](https://github.com/itshak/ChessCoachPal/actions/runs/47668470494/job/146141781928) | 494/495; same registry assertion |
| [Source regression](https://github.com/itshak/ChessCoachPal/actions/runs/47668470405/job/146141781865) | 680 unit tests passed, one skipped; strict parity step blocked by the two old partial entries |
| [Independent signed website/MCP](https://github.com/itshak/ChessCoachPal/actions/runs/47668470417) | passed |
| [Adaptive Home and Calendar](https://github.com/itshak/ChessCoachPal/actions/runs/47668470423) | passed |
| [Security history](https://github.com/itshak/ChessCoachPal/actions/runs/47668470408) | passed |
| [Self-host Compose](https://github.com/itshak/ChessCoachPal/actions/runs/47668470610) | passed |
| [Backup-restore smoke](https://github.com/itshak/ChessCoachPal/actions/runs/47668470427) | passed |

## Evidence promotion and gate verification

- Invoice generation: exact source preview, strict root validation, reviewed
  pending period slices through the rendered form, immutable draft revision,
  exact receipt replay and persisted readback without prematurely posting debt.
- Bulk invoice delivery: strict shared consent, exact recipient approval,
  reviewed cancellation, stale recipient rejection, explicit individual
  void/delete denial, rendered confirmed delivery and captured SMTP, accurate
  result rows, independent readback and no duplicate delivery on replay.
- All 138 teacher-business route families are now classified complete,
  346 MCP tools are catalogued, 46/46 legacy gateway actions are evidenced,
  and 62/62 canonical and 93/93 behavioral checklist entries are verified.
  Seven reviewed browser-only authentication/hosted flows remain outside the
  teacher-business parity count.
- Local strict parity, all 33 parity guards, typecheck, changed-file lint,
  strict attendance, predecessor source inventory and seven release-helper
  tests passed after the evidence promotion. The overall browser test now
  uses an isolated teacher and verifies the full registry without lowering
  any assertion.

These local checks do not establish that the final promoted commit has passed
hosted CI. In particular, the previously blocked all-route runtime test must
now run its remaining student-profile scenario successfully.

## Immutable candidate inputs for independent review

- `assembled-draft.sql`: `bb0fa2777f732da5f2f699d58b75131786b549a44ea7040fa4cfc933c501fa98`
- `assembly-review.json`: `885aac7a79fb09fdbf0b451727053a1e863663d4f5f2c9949944980398ce2860`
- `field-inventory.json`: `e86a20c2190a9da9d5290bddd06e6deb23ac499798d0e996a9f9f6c5ad7f26f7`

These checksums identify inactive review artifacts, not an approved next lock.

## Remaining adoption and release gates

1. Verify the complete promoted head in hosted CI, including the strict parity
   assertion and all remaining source, browser, security and recovery gates.
2. Independently review the exact candidate catalog and semantics, reconcile the
   successor-specific transition manifest, required objects and typed/SQL-only
   inventory. The existing strict source-inventory check addresses the
   protected predecessor, not this final adoption requirement.
3. Review the complete exact successor and proposed lock in accordance with
   ADR-0020. A separate approval on the protected target base must bind the
   predecessor and successor lock digests; the construction PR cannot
   authorize itself. Preserve accepted source ancestry.
4. Integrate that reviewed base and run the exact activated successor checks
   before merging or archiving the implementation change.
5. Obtain separate explicit live-target authorization and test the independent
   off-host restore before any production cutover or release.

The protected migration, transition manifest, schema freeze lock, existing
permit and production are unchanged. No live reset, deploy, release or
approval is implied by this evidence record.


## Implementation-side adoption preparation

The original successful targeted job artifact was downloaded and rechecked
on aiserver. The independently restored schema catalog compared equal to
the original (zero differences). The generated TypeScript file is byte
identical to the committed successor type file; the full checker verified
132 physical tables, 1,461 columns and 23 enums.

- `transition-manifest.proposed.json` is a review-only single-baseline
  manifest generated from all physical tables and distinct public routine
  names in that actual catalog (461 required object names). It passes the
  existing transition contract against the exact inactive assembled draft.
- `adoption-inventory.json` pins the draft, generated types and proposed
  manifest, and explicitly lists 21 predecessor required objects absent from
  the successor. These omissions require semantic review, not automatic
  approval merely because the new schema boots.
- `scripts/check-successor-adoption-review.mjs` verifies these review
  inputs against each fresh candidate catalog in hosted candidate CI.
- The Ark foundation audit exposed remaining raw inputs/disclosures after
  the strict parity gate opened. Seven screens now use the existing shared
  Ark input/disclosure controls. Audit and TypeScript passed locally; rerun
  rendered acceptance on the exact amended head.

No protected file or permit has been changed. This proposal does not
substitute for the separately reviewed accepted source commit and lock.

## Post-review activation acceptance continuity

The activation branch retains both disposable fresh-schema acceptance matrices.
The source selector verifies the exact reviewed draft and canonical baseline
body, with only the approved header difference, and the matching manifest.
On the predecessor it regenerates the candidate; on the activated branch it
installs the actual canonical migration without substituting the draft.
Both paths retain SQL, HTTP, browser/MCP, catalog/type and independent restore
checks. Source-selection tests reject unexpected source and manifest changes.
The hardened catalog evidence reference is PR #290 run 47686541633, targeted
job 146199229491, commit 23a7959831e0272f8497631693558feb74752ae1.
No approved lock, permit, SQL or transition manifest bytes have changed.
