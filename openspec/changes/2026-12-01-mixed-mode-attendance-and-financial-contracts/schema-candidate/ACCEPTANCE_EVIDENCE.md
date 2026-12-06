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
