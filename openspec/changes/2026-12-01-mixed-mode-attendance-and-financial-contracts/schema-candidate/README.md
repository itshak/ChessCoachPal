# Physical schema construction candidate (unactivated)

Owner authorized the clean-slate implementation. This directory is an **intermediate source artifact**, not a migration, not a fresh-install baseline and not an accepted schema successor. Do not install or run it against any database. The canonical baseline, transition manifest and freeze lock remain unchanged until the entire successor is assembled and independently reviewed.

`relations.sql` is concrete PostgreSQL DDL for the replacement domain relations. It establishes one location/duration contract, private/group recurrence, separate planned and observed lesson fields, mixed attendance, immutable agreement versions and components, native obligations/receipts/allocations/reversals, invoice documents, participant coverage decisions and flexible credit quantities/returns/refund evidence. Existing teacher, student, group, workplace, dated enrollment, contacts, payer assignment, materials, report and SaaS subscription identities are retained.

`guards.sql` contains construction-stage owner locks, schedule/attendance guards, net monetary and credit projections, allocation/reversal caps, immutable event guards and explicit owner-read RLS/ACLs. These are not yet the complete SQL writer/audit/restore layer.

`source-dependencies.json` records the pinned lexical dependency inventory (216 paths, 89 application paths, 88 affected SQL routine definitions and 2,402 matched path-lines). The earlier substring inventory counted different matches; this file uses exact identifier tokens, including the independent payments table.

`context-agreements.sql` adds the typed default resolver, source revisions and deferred effective-version/component guards. `credit-provenance.sql` adds original funding lots and exact quantity debits, retaining funding provenance through transfers. These fragments are intended to be assembled once in dependency order: relations, guards, context-agreements, credit-provenance, settlement-invariants, finance-writers, agreement-writers, credit-writers, teaching-writers, remaining posting/scheduling/provider and restore routines.

`settlement-invariants.sql` adds deferred aggregate allocation/reversal caps, effective payer resolution, canonical financial source keys and participant decision/credit/charge consistency. It still needs the complete amount-selection, eligibility and mutation writers.

## Decisions used in the physical draft

- Keep `starts_at` and `duration_minutes` as the planned scheduling fields, and store explicitly observed/confirmed actual values separately. A nullable default location inherits; an explicit unspecified typed location stops fallback. Duration has its own inherit/clear/explicit discriminator.
- A recurring root is a retained canonical slot. Its private/group scope is determined by exactly one student/group ID, and actual occurrences use a single root/local-date uniqueness rule.
- An agreement header owns stable scope; immutable versions own explicit counterparty mode, currency, effective dates and payment arrangement. Normal participant pricing resolves the independently dated payer assignment, not a shared group rate's counterparty. Components own rates/percentages and calculation basis. Future termination has its own closure event, not a rewrite of original terms.
- Invoices only reference obligations; status describes document lifecycle. Paid status and outstanding balance derive from canonical receipts, allocations and reversals.
- One current financial decision per frozen participant points to an immutable decision record; history and returns remain independent events. Original paid/free entitlement lots are internal breakdowns of the same ledger; transfer preserves the originating purchase and a refund of transferred paid units must first return them to that origin. A prepaid entitlement has a purchase-obligation link or explicit free-grant policy. Refund provenance must reference a funding allocation to that exact purchase and a reversal of the associated receipt.

## Integration checklist — not completed

- Replace the affected original table declarations and their later amendments, old constraints and indexes. Delete old invoice `payments` storage, old student/slot/session/global rate and travel fields and all `is_home_visit` consumers. Do not retain any old-name compatibility views or RPC wrappers.
- Reconcile every existing FK, including canonical roster corrections, occurrence exceptions, make-ups, exact sponsor/private series, backup and restore. Ensure no cascading deletion of posted history except authorized account erasure.
- Complete transactional guards and RPC bodies for default resolution, schedule materialization, attendance and closure, version overlap/component shape, obligation evaluation, invoice creation/delivery/provider reconciliation, participant decision and redemption/reversal/transfer/refund/funding. Add RLS, explicit grants, owner-row locking, request replay and immutable audit protections on all new and changed relations. A physical FK is not sufficient to prove business invariants.
- Update generated TypeScript, transition manifest, strict inventory, synthetic fixtures and all affected SQL restore/export/erasure contracts. Then assemble the entire canonical baseline in one source change; only then run schema tests.
- Implement all feature services and UI/MCP consumers after schema candidate verification. Perform exact protected-base successor permit and independent CI review under ADR-0020.
- Do not mark the OpenSpec implemented or deploy/reset a real database.

No schema tests have been run on these incomplete construction inputs.

## 2026-12-02 — transactional writer construction

The following source fragments have been added, not activated:

- `finance-writers.sql`: owner-locked command receipt helpers, manual receipt, allocation, reviewed reversal, invoice-document create/void. The generic reversal path rejects package-linked and unverified provider refunds.
- `agreement-writers.sql`: typed immutable agreement-version writes with effective-date closure and deterministic role-specific occurrence precedence.
- `credit-writers.sql`: funded/free package creation, lot debit, grant/forfeit/expiry, transfer, manually recorded same-package refund, and reversal of current participant settlement.
- `teaching-writers.sql`: revision-checked actual lesson and per-participant observations, audit hooks and deferred final duration consistency; new immutable close-time selection of financial terms, including unknown. Occurrence finance must reference those selected terms.

Physical implementation choices: use the existing owner-scoped agent receipt relation for root idempotency; use explicit package selection and oldest eligible lot ordering inside that package; record provider-origin refunds only through a future verified event writer; use a separate immutable snapshot of selected terms at lesson close rather than re-resolve historical prices when posting.

Still unimplemented: canonical baseline composition (including exact removal of every superseded table/column/function/constraint/grant), explicit terms re-review and replacement-obligation semantics after corrections, complete occurrence/period amount calculation and approval/credit redemption writer, group/private recurrence and session creation/rescheduling, provider and invoice send/revision integration, restored historical evidence and account erasure, typed contracts, API/MCP/UI, parity registry and verification. The new snapshot relation must be included in backup/restore and the dependency crosswalk. The unchanged baseline remains authoritative until the complete successor has been assembled and independently reviewed. No test execution against partial inputs, no schema-freeze change, no live reset.

## 2026-12-02 — additional candidate commands (not installed)

- Occurrence, coverage and period posting: shared preview/calculation and confirmed posting, single-package deduction with residual, fixed/period and explicit revenue evidence.
- Scheduling writers: group/private/ad-hoc creation, root/date materialization, cancellation and rescheduling, future terminal segment changes. Materialized/history-bearing changes still require explicit reviewed correction support.
- Terms review: close-time payer evidence (including unresolved assignment), explicit preview and append-only review when prior active financial decisions have been reversed.
- Provider checkout: canonical receipt and allocation from a trusted verified payment-intent callback; attempt history replaces mutable checkout fields on invoice. An open checkout fences conflicting financial operations. Provider verification, draft revision/issue, delivery and webhook consumers are not yet integrated.

This is construction source only, not a passing schema. Preserve unaffected features, exact-source and portal boundaries, account erasure, backup/restore, typed manifests and all acceptance gates in the integrated successor. No candidate tests or protected lock changes.

## 2026-12-02 — correction, document and source-assembly construction

- Invoice revision/issue/void drafts preserve revision history, release replaced document lines without deleting obligations and reject removing paid obligations. Actual dispatch, verified provider refund and application consumers remain to be integrated.
- Explicit hourly basis distinguishes contracted, instructor-actual and participant-actual duration. Period inclusion, approved add-ons and nonbillable decisions are separate outcomes. Contact-reported cancellation has distinct provenance; it is not automatically teacher-observed or billable.
- The teaching correction fragment adds roster/attendance correction, archived-student recovery, cancellation snapshots, daily lesson/material close and rescheduling drafts. The portal fragment preserves scoped cancellation and notification evidence with owner/grant/session checks.
- The restore/erasure fragment is incomplete and must not be activated. Its allowlist, trusted backup authenticity, historical provenance guards, generated values, dependency order, restrictive and cyclic foreign keys, checkout and entitlement-lot deletion, and Auth/Storage integration require explicit reconciliation. The teaching and restore construction passes ended at their execution limits; their output has not passed runtime verification.
- The lexical assembler is a preliminary fail-closed prototype. The PostgreSQL-aware `catalog_source_plan.py` (dependency pinned in `source-assembly-requirements.txt`) inventories parsed statements, identifiers, foreign-key edges and proposed routine replacements, and accepts only a complete, digest-pinned ordered source plan for inactive output. The compiler is not a dependency-order solver or approval authority.
- `source-catalog-review.json` records the current review queue: 1,819 original statements and 580 candidate statements. Of the original statements, 268 concern replaced relation DDL, 193 concern routine/ACL replacements, nine require legacy-reference rewriting and 48 require dependency review; 1,301 are proposed for retention. These classifications are review inputs, not verified semantic equivalence. PL/pgSQL bodies are inventoried lexically, not validated by PostgreSQL execution. Dynamic references and application consumers still require review.

The 19 construction SQL files contain 5,949 lines and have been parsed at the top-level statement layer. No complete ordered source plan exists yet. No complete fresh baseline has been produced, no database tests or CI have run on the successor, and no freeze lock, canonical migration or deployment has been changed. Do not treat these artifacts or the inventory as completion of any acceptance gate.


## Consolidated construction draft

The direct implementation now includes canonical balance readers, location and
duration default commands, reviewed make-up scheduling, student/workplace
lifecycle integration, and atomic chapter assignment using the canonical
session creator. Defaults, occurrence exceptions, and already-used make-up
sources have additional mutation guards.

`assemble_successor.py --draft` constructs `assembled-draft.sql` from the
pinned predecessor and candidate fragments, with one disposition per original
or candidate statement recorded in `assembly-review.json`. The draft is an
inactive construction artifact, not a migration, freeze authorization, or
verified canonical database. The source scanner resolves explicit routine
references (not PL/pgSQL semantics). The four remaining source-completion
gates are preserved in the manifest.

No local database or application tests were executed. Database and application
verification must run in GitHub Actions after the corresponding source
completion gate. The active migration, freeze lock, main branch, and deployed
database are unchanged.


### 2026-12-03 construction checkpoint (not acceptance)

The separate `construction/2026-12-03-coaching-schema-successor` ref contains direct source edits for isolated CI ports, a deterministic CSV fixture, a transaction-bound recovery context, closed erasure inventory, FK ordering, owner-bound replay, fresh-root restore and exact readback. A synthetic round-trip test covers populated-target rejection, owner scope, replay and forged GUC rejection. No tests have been run on this checkpoint. The generated draft and assembly-review JSON have deliberately not been regenerated. Do not run or merge this ref as if it were an accepted successor: retained recovery triggers, full inventory, provider/Auth/Storage reconciliation, shared API/UI/MCP callers and final evidence remain incomplete.

Manual dispatch on the named construction branch compiles twice and checks exact hashes before disposable SQL installation; normal PRs still require byte-identical committed assembly. The generated draft is not release acceptance. Full runtime integration and independent recovery remain open.

### Consolidated construction batch (2026-12-03)

The generated SQL and assembly-review manifest now match source again. The
candidate adds shared, strictly validated typed owner-JWT command contracts
in `lib/server/coaching-successor-service.ts`, including scheduling, lesson
observations, settlement, package and invoice operations. The candidate
workflow checks the complete authenticated RPC argument inventory and runs
a signed-in PostgREST smoke against the disposable fresh successor. Recovery
additions include exact non-secret profile readback, current capacity counter
preservation, and retained FK owner-scope checks.

This remains a construction checkpoint, not acceptance. The new service is
not registered with the predecessor website or MCP catalogue; the replacement
consumers, rendered UI, authenticated browser/MCP parity, external delivery
and provider reconciliation, independent recovery and exact schema-freeze
approval remain required. No release is authorized. Standard workflows still
exercise the protected predecessor until the accepted cutover. No test
expectations, schema lock, parity guard or protected baseline are weakened.

### Application integration batch (2026-12-03)

The previous construction commit `a1b5da5ce0c2be3905e0f18380e9faa669eedc4f`
passed disposable PostgreSQL, recovery and authenticated PostgREST checks in
GitHub Actions run 47004781179. The predecessor E2E run 47004788701 also passed;
this does not verify successor UI behavior. Predecessor backup smoke failed on
an enrollment-date fixture; the security history scan encountered HTTP 403.

This batch registers all 43 successor owner operations with the browser POST
gateway and named MCP catalogue; the four existing native finance write
endpoints now invoke the successor contract directly. The native ledger panel
uses reviewed exact calculations, versioned terms, native receipts, allocations
and corrections. Stripe checkout and webhooks use stored provider-attempt
evidence, explicit reviewed-balance confirmation, provider-account and
successful-payment-intent verification; no predecessor payments insert or
paid-status mutation remains in the webhook. Provider notification and refund
handling, orphan-attempt recovery and full mocked provider integration still
require acceptance. The candidate workflow now builds the production Next app
and exercises a signed browser session and real delegated OAuth MCP against the
same disposable successor. It does not remove predecessor acceptance tests.

This is a nondeployable construction checkpoint. Remaining consumers include
the existing calendar/lesson and student UI paths, recurrence lifecycle,
agreement and credit editors, invoice document/read/send/export/PDF and scoped
portal finance, policy settings, full type and manifest reconciliation, and all
independent parity/backup/freeze evidence. The parity inventory deliberately
records migrated but unverified endpoints as partial. Do not activate the
candidate or deploy the construction branch against the predecessor database.
No protected baseline or lock change is authorized by this checkpoint.

### CI-driven integration follow-up (2026-12-03)

Run 47008401113 reached the Next.js build after passing its SQL and HTTP
steps, then reported two Stripe SDK signature errors and one translated
category-key type error. The standard CI strict parity gate correctly
reported seven partial surfaces. The security history audit passed
(47008421555); predecessor backup smoke failed because the test incorrectly
assumed a seeded occurrence existed. The new fixture constructs both exact
occurrences and their enrollment, within rollback.

This batch corrects those build errors, migrates invoice list and detail
readback to the owner-checked successor snapshot, and exports canonical
receipt and recorded refund events in minor units rather than treating
allocations or invoice totals as cash. List rendering distinguishes
unposted proposals from posted debt and document state from settlement.
Successor browser/MCP evidence now includes invoice detail and export.
The existing invoice mutation and delivery UI, full portal and other
domain migrations are still outstanding; strict parity remains blocked.
No production or protected schema changes.

### Native PDF and transport follow-up

CI 47058807227 reached the production build after targeted SQL acceptance. This batch fixes the remaining category translation type and two stale fixture foreign keys. PDF rendering now uses posted native obligations and allocation balances; pending proposals and stale line amounts are rejected. Recipient scope checks exact complete active obligation evidence. Single and bulk send require reviewed destination/message digests and the native approval/claim/resolve path. SMTP or Resend acceptance is transport evidence, not proof of inbox delivery. Ambiguous outcomes stay fenced; BCC and checkout are not inferred. Pending-source promotion through send preview, contact-change race fencing, provider reconciliation, actual browser delivery acceptance and lesson/credit UI migration remain open. Strict parity is not yet accepted. No protected schema or deployment change.

### Consolidated scheduling and lesson integration batch

Previous candidate run 47063907925 passed targeted SQL, signed-in HTTP,
production build and authenticated browser/delegated MCP evidence. Compose
47063920946 and restore 47063925186 passed; standard CI 47063912418 still
reported incomplete parity and security history 47063929544 encountered API
HTTP 403. Those results do not verify this new batch.

Native private/ad-hoc creation, attendance correction, roster correction,
daily completion, reviewed rescheduling, cancellation and recurrence controls
replace their predecessor write paths. Lesson notes are atomic on creation;
omitted participant observation fields preserve prior facts. Make-up policy
and expiry are captured with the attendance observation; corrected student
notice uses the original policy rather than current settings. Recurrence
materialization uses exact owner/root/local date/revision identity. Tests
cover stable identity, incomplete inventories, note preservation and frozen
make-up eligibility. Calendar token feeds are read-only and currently expose
only materialized occurrences; they no longer elevate a token into a writer.

This remains a nondeployable construction checkpoint. Remaining work includes
older professional recurrence/preview consumers, compensation/credit and
default editors, full invoice mutation and pending-source promotion, portal
finance, cancellation notifications and provider reconciliation, generated
type/object inventory reconciliation, complete successor E2E and restore/
erasure evidence, and separately approved exact schema freeze. Existing
materialized occurrences must be reviewed individually before recurrence
splits. Parity stays partial until authenticated evidence exists. The protected
baseline and schema lock remain unchanged.

### Native finance terms, prepaid packages and settlement batch

Previous run 47069259144 passed 32 shared-contract tests, targeted SQL
acceptance and authenticated HTTP smoke. The production build failed because
four predecessor E2E fixtures still imported the removed production planner.
This batch keeps that pure seed planner under e2e/helpers only; it does not
restore a legacy production writer. Standard strict parity remained failed;
Compose, predecessor backup/restore and security history passed.

Adds paginated native agreement/version/component and credit/funding inventories
and scoped finance selection reads, with the same SQL owner authorization and
schemas for browser and MCP. Settings now edits immutable dated compensation
and participant terms, including component eligibility, payer resolution, and
explicit prior-version closure. Student finance creates typed package units,
reads lot-backed balances, records reviewed grants, forfeitures, transfers,
expiry extensions and teacher-confirmed refunds, and previews/commits exact
package or period coverage, terms review and settlement reversals. Dashboard
credit expiry uses funded quantities, not invoice state or row counts.
Package read/write and return API/MCP aliases use native semantics.
New synthetic SQL covers a complete lesson-count redemption/return and
transfer; authenticated browser/delegated MCP tests cover the new inventory,
free package creation and reviewed adjustment.

This remains a construction checkpoint. Prior agreement-specific forecast/
sponsor/series APIs, invoice mutation and provider reconciliation, portal
finance, defaults editors, calendar feed expansion, exact type/object
manifests, independent successor restore and complete E2E still require
integration/acceptance. Selector reads have explicit bounded inventories,
with error rather than silent truncation; some enum labels remain technical.
No protected baseline, schema lock, main or deployment change.

### Native invoice document and payment integration batch

The preceding 47085369208 run passed the 32 shared-contract unit tests
and authenticated HTTP smoke but failed the restored-redemption constraint
because PL/pgSQL record variables shadowed joined aliases. The restore-only
scope guard now uses distinct table aliases; original ownership, relationship
and ledger checks are unchanged.

The invoice workspace now reads native snapshots and lets the teacher choose
posted obligations, explicitly preview typed occurrence/coverage/period
recipes and save a private draft. Proposal amounts are not debt. Confirmed
payment specifies timestamp, method, amount and exact per-line allocations;
pending sources promote in the same transaction. Draft revision and void
require exact review; original document and cash history remain immutable.
The old period-rate invoice generator and invoice payment insert/delete
paths no longer write retired schema. Allocation reversal does not refund
cash. Bulk delivery retains the explicit recipient preview; destructive
bulk actions require individual revision review, and permanent document
deletion is intentionally unavailable. Pending delivery review recalculates
recipes, checks contact scope and hashes the authorized recipient; the trusted
send path compares the claimed recipient and promoted document before
invoking transport. Checkout claim rejects pending proposals and active
delivery fences. New acceptance exercises non-mutating pending delivery
review and owner-scoped invoice choice queries across browser/MCP.
No production release is implied.

Limitations: source proposal selection still uses explicit IDs rather than
full human-readable source pickers; verified provider refund/reconciliation,
portal financial reads, remaining legacy agreement/credit callers, defaults
and calendar feed expansion, generated contracts and full regression tests
remain outstanding. Existing predecessor tests are not disabled, and strict
parity remains partial. No change to protected active baseline or freeze lock.

### Removal of superseded compensation and credit application surfaces

The 47088690838 candidate run reached COACHING_SUCCESSOR_TARGETED_ACCEPTANCE_OK,
including synthetic redeemed-credit recovery and invoice delivery review.
The application and Docker builds then failed two typed translation keys;
both enum arrays now preserve literal types. Strict parity remained incomplete.

Per ADR-0017, this batch deletes the previous compensation, sponsor and
private-series services, six corresponding API routes, duplicate credit
adjustment service and named/agent-v1 commands, and unused predecessor UI
panels. The native agreement inventory, exact-session/series/group/learner
scopes, saveVersion, terms review, occurrence/period posting, package and
settlement commands are the sole replacement path for those operations.
The prior earnings and monthly review endpoints and unused panels are also
removed; native financial reads supply posted actuals, and a paginated
native period discovery command uses the exact immutable evaluator used
for posting. Blocked evidence is identified explicitly. Added reviewed
version closure (without another version), guarded by history and revision,
with a durable request receipt. The browser and MCP share its contract.

The predecessor-only unit test requiring old-schema support is replaced
with native scope/list/closure contract tests. SQL and delegated-browser/MCP
regressions now include closure, stale/cross-owner rejection, fixed-period
review, preview hash, posting and replay. Remaining predecessor E2E
fixtures and pure-model tests still need replacement with equivalent
successor acceptance (not compatibility support); existing gates remain
enabled. Portal finance, provider refunds, defaults, calendar expansion,
complete forecast and recurrence scenarios, exact generated types/object
inventory, full green CI and one independently accepted schema freeze
remain outstanding. No main, active schema lock or deployment change.

### Guest finance and planned context defaults

The 47093259213 candidate run rejected an incorrectly retroactive closure
fixture; the prospective closure rule is unchanged and enforced before
the command receipt, with trusted historical restore retaining the original
closure date. Student-specific compensation now locks and checks the full
dated workplace enrollment at approval. The frozen-baseline source test
retains its SQL assertion and checks the replacement writer rather than
the deleted predecessor module. The prior Docker build passed.

Guest invoice read is a single service-only, token-authorized snapshot.
Only sent documents containing exclusively native participant or package
obligations attributable to the exact grant learner, workplace and payer
are visible. Posted balances come from obligations and net allocations,
not a separate invoice payment table. Checkout URLs require an exact
open provider claim matching the live revision and outstanding amount.
Negative cases deny coach earnings, drafts, revoked grants and direct
authenticated RPC access. Synthetic acceptance creates, approves and
delivers an actual purchase document and checks the minimal guest DTO.
Owner-scoped defaults inventory and rendered editor support workplace,
group, learner and dated enrollment location/duration, with explicit
inherit/unspecified semantics, revision checks and replay. Browser and
MCP share the 51 native commands. Locale text added in en/he/ru.

Provider refund reconciliation, non-location/duration default fields,
calendar feed expansion, exact source selectors, complete predecessor
test migration, generated DB contracts and full green release acceptance
remain open. No compatibility routes, protected baseline change, main
merge or deployment. All verification is dispatched through GitHub Actions.

### Recurring feed projection and verified refund reconciliation

Prior f4afdfc candidate acceptance passed fresh SQL (target marker),
39 shared-contract tests, authenticated HTTP and browser/delegated MCP
slice, production Docker, Compose and predecessor backup smoke. Standard
CI still rejected 30 partial route surfaces and stale component/import
inventory; this batch updates the reviewed component inventory and
actual invoice-generator shared imports, not the strict release threshold.
The security history scan's reachable-Git job passed; the Actions archive
job got a GitHub API HTTP 403. Full E2E was cancelled, not accepted.

Adds future-only recurrence projection with local civil dates, exact rule
identity, native planned duration, current eligible roster, overlap and
exception checks, and no session writes. The owner command is available
through website and MCP; trusted token feeds reauthorize the token and
expand with no private location or meeting URL. A stable series/date UID
survives materialization; persisted rows, including cancellations, take
precedence. Portal forecasts are learner/workplace filtered. The separate
forecast and recorded read are not one atomic snapshot; a simultaneous
schedule change can require the next subscription refresh.

Adds owner-reviewed, provider-retrieved succeeded Stripe refund evidence
and exact account/intent/currency/amount validation. Provider refund ID
deduplicates across retries. Trusted service-only SQL records the actual
refund in financial_reversals; ordinary receipts require sufficient
unallocated money. Exact paid package reconciliation atomically reverses
funding, purchase obligation and cash, and debits unused originating lots.
The website and named MCP commands use the same service; neither initiates
a new external refund. CI uses synthetic provider evidence and mock API
reads, never a live refund. Automatic webhook notification/reconciliation
queue for unreviewed refunds remains open; no automatic package selection.
New tests cover forecast identity, scope, materialization and verified
refund validation/replay and purchase ledger/portal readback. Full parity,
remaining default fields, predecessor source removal, exact generated
contracts and final freeze remain outstanding.

### Retired pricing removal and exact backup integration

Candidate 185be478119eddc5337e30a4f3f01b7444764b1d passed the
fresh-schema successor suite (45 unit tests, SQL, authenticated HTTP,
production build and delegated browser/MCP integration), Compose,
backup/restore smoke and security audit. Strict parity was incomplete
and the separate standard E2E run was cancelled; no release acceptance.

This batch removes mutable global/student rate and travel-fee writes,
duration-rate maps, global financial attendance flags, the obsolete
invoice generator UI and predecessor money/credit derivation modules.
Document currency/cadence and nonfinancial scheduling rules remain.
Current agreement versions are the only source of rates and billing
eligibility. Native acceptance covers funded lots, actual attendance,
reviewed terms and immutable money rather than testing obsolete pure
pricing functions. Existing policy/profile tests assert retired fields
are rejected even when formerly valid. No compatibility layer added.

Owner backup now reads the exact native SQL snapshot and verifies the
complete table inventory, owner and capability exclusions. The web JSON
download is the trusted-source recovery artifact; model/CSV analysis
projection redacts provider/capability fields. Uploaded backups are
preview-only in ordinary web/MCP: the old untrusted merge restore is
removed. Exact full restore remains service-only with independently
verified source provenance and an empty same-owner target. The former
teacher merge-import behavior is intentionally unavailable; a complete
operator-facing recovery workflow and replacement portable teaching
import UX still require acceptance. No upload digest confers authority.
Added a candidate CI artifact for actual generated PostgreSQL type
contracts, to be reviewed against the exact candidate before activation.
Full E2E fixtures, inventory/typed contract promotion, other planned
defaults, complete parity and protected schema approval remain open.
No changes to active baseline, schema lock, main or deployment.

### Generated native row contracts and calendar evidence

Run 47111974272 for 0bcf0582c4524bc766c383dab566928ef0cc4d6f passed
deterministic assembly, shared unit tests, fresh SQL, authenticated HTTP
and generated the real successor database types. Build stopped on a
duplicate test-local preview variable; corrected in this batch. Compose
and predecessor backup smoke passed, full E2E build had the same variable
error, strict parity remained red, Actions history audit got HTTP 403.

The checked-in successor generated type file is byte-for-byte the CI
artifact generated-database.ts (SHA256
ae152569a819aff8744ca1bdf1a15ce6338bd7ec781160411635600c20e90792).
Its actual database catalog has 129 public physical tables and 1380
columns; the generated inventory contains all 129. No generated rows for
retired lessons/payments. Production imports now use this successor file.
Protected predecessor types remain only for the existing freeze audit,
not production application compatibility. Fresh CI regenerates the
exact file, compares bytes and independently checks physical table/row,
enum, computed-field and nullability inventory against the catalog.
Do not infer permission to write from generated Insert/Update types.

The calendar DTO now carries typed planned and actual locations, actual
start/duration and origins; guest projections omit owner-only context.
Calendar detail displays planned versus observed facts (unknown remains
unknown). Removed old production home-visit flag and unused attendance/
credit calculation helpers. Predecessor recurrence test fixture logic
is isolated to e2e/helpers until the full E2E migration, not production.
New authenticated route tests cover named credit-package list/create/
expiry and cross-owner, malformed-body, CSRF finance mutations.
Remaining full E2E migration, rendered UI coverage, verified provider
refund discovery/notifications, recovery UX, complete parity, independent
acceptance and final protected schema promotion remain outstanding.

### Live refund discovery, advisory notices and owner denial

Run 47114053916 for 217f87c passed 78 unit tests, fresh SQL,
authenticated HTTP, production build, regenerated byte-exact type
contract and independent 129-table/1380-column/23-enum catalog check.
The expanded browser suite reached financial owner denial but found
foreign occurrence approval returned business conflict (409), not
authorization denial (403). This batch fixes the SQL owner/participant
check, retaining the test's exact denial requirement.

The shared provider refund list is a paginated read of one owned verified
receipt's live succeeded Stripe refunds, with reconciliation derived from
native financial reversals. No new financial authority. Signed refund
webhooks re-read provider evidence, verify owner/account/intent/currency
and surface deduplicated in-app advisory review notices. Receipt notices
also use stable IDs; a notification failure requests webhook retry rather
than rolling back verified money. Payment-intent metadata supports safe
retry when Stripe delivers the refund event before the receipt event.
Ordinary unrelated provider charges are ignored. The notification CHECK
adds the explicit refund-review type; no physical column/type changes.
The review notice links to the exact receipt/refund form; no automatic
refund, package unit selection, or cash posting is performed. In-app
notices respect teacher preferences. Email/push receipt notification
outbox and unresolved external checkout claims still need completion.

Added mock provider pagination/evidence/notification tests, missing
receipt web/MCP authorization, exact dashboard expiry, and bounded retry
of GitHub API rate-limit responses. Security scans remain fail-closed
when inaccessible. Current generated type contract must regenerate
unchanged; full CI will verify. Strict parity, remaining regression
fixtures, recovery UX, complete default/observed-context and final freeze
acceptance still open. No main merge or live deployment.

### Consolidated integration and acceptance batch

Previous candidate commit 0b84ad946208fee7647588ee7a2fef097a1f4d1b:
successor workflow 47115676406 passed SQL, authenticated HTTP, generated
contracts, production build and signed-in browser/MCP slice. Compose
47115690472 and predecessor backup/restore 47115695360 passed. Strict parity
47115681925 failed (33 partial routes), predecessor E2E 47115686108 was
cancelled, and security history audit 47115701487 could not enumerate runs
because GitHub returned HTTP 403. Nine exact dedicated route pairs now have
that successful browser/MCP evidence recorded; remaining routes stay partial.

This batch adds operational workplace metadata with owner-active contact
validation and shared revision-checked browser/MCP mutation; exact currency
minor-unit rendering; expanded completion observation validation; roster
CSRF protection; broader redaction; dedicated invoice/calendar parity
assertions; synthetic successor seed; independent fresh-target native
owner restoration and Storage byte round-trip; and separate full successor
regression and source-regression jobs. The disposable restore copies only
synthetic data, never connects to a deployed target and checks actual
catalog equality and complete domain readback. Credential-bearing install
and restore logs are kept in ephemeral scratch, not uploaded.

These additions require fresh CI evidence. The full regression suite still
contains predecessor-era expectations and fixtures; no test is declared
passed solely because it is scheduled. The protected baseline and approved
schema lock are intentionally unchanged pending complete release acceptance.
Do not deploy or claim final functional parity while required gates are red.

## Field-level source disposition inventory

Run `python3 field_inventory.py` using the pinned pglast environment from
`source-assembly-requirements.txt` after regenerating the inactive draft.
`--check` detects stale inventory. `test_field_inventory.py` exercises
the source parser and pinned predecessor/candidate delta without contacting a
database. `field-inventory.json` records every public table and column in the
two source trees, parsed declarations and explicit nullability/constraints,
and mechanical keep/replace/drop/add classifications. It complements, not
replaces, the statement dispositions in `assembly-review.json`.

Mechanical equivalence is not semantic acceptance. Conventionally named
constraints and database-generated nullability still require independent
materialized catalog comparison. Every dropped/changed field still needs
an authoritative destination or intentional retirement and a caller review.
The December 3 handoff's dated group memberships, material revisions,
instructor work, calendar projection, period and liability/coverage design,
issued document payload and provenance remain open until implemented and
verified. No freeze, activation or production permission follows from this
inventory.

### Dated group membership and material content construction batch

The inactive candidate now binds group membership to explicit workplace-local
inclusive dates and a verified parent workplace interval. Join, end, and
future cancellation use the existing owner-scoped command receipts; rejoining
creates a new interval, and append-only membership events retain prior
revisions. Materialized rosters pin the membership identity/revision effective
on the original occurrence date. Unknown historical starts are not silently
converted into finance evidence. Workplace closure must review its exact
affected group intervals atomically; existing booked commitments require
individual reviewed correction before an incompatible closure.

The current typed material catalog remains the sole editable source.
Immutable content snapshots preserve the payload, digest and external-source
provenance; links, assignments and teaching evidence pin content revisions.
An earlier unversioned teaching claim is explicitly historical_unknown rather
than a claim about today's edited content. External source versions/digests
reported by teachers are not treated as provider attestations. Trusted exact
recovery preserves historic evidence/link timestamps and archived references
without granting ordinary callers direct catalog-write authority.

Local evidence: the entire assembled draft loaded into a fresh, socket-only
PostgreSQL 17 cluster using minimal synthetic auth/storage schemas and roles.
The complete synthetic-acceptance.sql returned
COACHING_SUCCESSOR_TARGETED_ACCEPTANCE_OK, including dated roster and
material revision tests, ACL assertions and the existing exact backup,
erasure and restore round trip. The temporary cluster was removed after each
run. Four field-inventory tests and deterministic inventory checking passed.
This is database-level synthetic evidence, not real Supabase Auth/Storage,
independent cross-instance restore, browser/MCP acceptance or release
approval. The draft digest tested was
6b354e0d8879ffe5fd1777bff55497e82659d63d53a885c7c32f615fcacf873c.

The candidate's new group commands and reads, material history UI and external
metadata inputs still require application porting; generated database types
and object manifests must be regenerated against the finished candidate.
Remaining structural handoff items (calendar projection, instructor work,
contract periods, split coverage/liabilities, issued documents and broader
provenance) are not accepted by this batch. Do not activate the draft or
change the protected baseline/lock. All full-stack and strict parity gates
remain required.

### Correction dates and exact delivery artifacts (construction)

Manual cash refunds require the actual confirmed economic timestamp, distinct from the immutable recording time. Provider refunds use the verified provider timestamp. All reversals of one package refund retain the same operation request ID and effective time; ordinary reviewed corrections without a supplied date take the server's recording instant. The cash CSV filters by economic date (UTC) and emits both event and recording timestamps. The same owner-scoped obligation report also supports an optional explicit recorded-as-of timestamp. The historical projection filters immutable posting/allocation/receipt record times and includes a grouped reversal only after all its rows are recorded. It reconstructs recorded facts, not economic-date cash flow, not an exact transaction-commit snapshot and not prior profile labels. Service period selection remains separate; no unallocated cash is attributed to a workplace. Current totals remain the default.

The trusted sender stages the exact PDF bytes and SHA-256 under its one-use delivery claim before attempting SMTP or Resend. Staging is replay-safe and immutable; an unresolved send keeps its bytes. Delivered claims must bind the same hash. The authenticated owner download reads the original bytes, not a newly rendered document, while current balances are independently projected. A single archive is bounded to 2 MiB decoded; the existing MCP inline limit is 512 KiB, above which the owner uses the authenticated website. Exact backup/erasure includes staged bytes; model analysis export strips them. This is candidate implementation evidence, not final approval or provider acceptance.

### Explicit per-lesson payer portions (construction)

The existing participant financial decision is the reviewed service assessment. A split_charge decision pins the exact evaluated terms, service amount, currency and 2–8 explicitly reviewed distinct active same-owner payer portions, including the original pinned payer. Each portion is one ordinary participant_charge financial obligation linked by a same-owner deferred FK and stable per-decision/payer source identity. The assessment itself is not a debt. Exact totals, original payer inclusion, immutable evidence, one current decision and all-or-nothing reversal are enforced. Direct correction of an individual split liability is forbidden while its decision is current. Existing allocations must be explicitly reversed before returning the settlement. Each payer gets a separate invoice using its posted liability; a single pending invoice recipe does not span multiple accounts. A subsequent approved assessment can follow a fully reversed decision. This batch implements per-lesson charge splits; period-level splits and splits combining different payer liabilities with prepaid/period coverage require further design and implementation. The normal single-payer path remains supported.

### Combined residual and period liability assessments (construction)

An explicitly priced monetary prepaid residual or a selected period add-on may be divided among 2–8 distinct active same-owner payers, including the pinned primary payer. The compatible credit portions plus posted residual portions must reconcile to the exact service assessment, with one decision and one grouped reversal. Nonmonetary coverage is not converted into cash. Packages remain scoped to the pinned payer/student/workplace; no automatic cross-account pooling.

Split participant periods use an immutable period_liability_assessments row as reviewed evidence (not debt), linked to ordinary participant_period obligations. The source guard prevents overlap across rate versions and unsplit/split paths. Each payer is invoiced from its own posted obligation. The primary portion is the single period coverage reference; reversal requires prior explicit return of dependent coverage and unallocation of receipts. All liabilities reverse in one operation, and deferred validation checks exact portions and total, including recovery. Pending single-account invoice recipes cannot create a duplicate active split period. Recovery now orders payer assignments after the verified enrollment they depend upon. SQL tests cover combined package residuals, period splitting, selected add-ons, duplicate prevention, coordinated reversal and exact backup round-trip. Historical material fixtures use the actual recorded civil day rather than the runner UTC day. Full hosted/browser acceptance and generated type reconciliation remain outstanding.

### Integration contract reconciliation (construction)

The fresh-Supabase regression artifact from source 09a73152a15ee29a8551f6a2fd98d9d21f41a10c, run 47234555122, matched the candidate digest and generated SHA-256. Catalog comparison verified 132 physical tables, 1460 columns and 23 enums. The hosted SQL suite and targeted authenticated HTTP suite passed; full browser acceptance was blocked by the generated-type comparison before synchronization. The generated file is copied exactly, not hand-written. Seven invoice suites now create financial evidence through native authenticated commands, using synthetic package purchase obligations for invoice-focused coverage. Native invoice writes remain owner-scoped and exact-review guarded, and legacy deletion assertions now require immutable history and reviewed voiding. Two removed credit adjustment gateway operations are replaced by native package preview/adjust commands; the legacy gateway count is 44, with all 44 requiring exact executable references. Strict release gates remain unchanged and incomplete.

### 2026-12-04 invoice lifecycle and group integration checkpoint (not acceptance)

- All 17 named billing lifecycle scenarios now provision real reviewed obligations and
  invoice documents; fixed-contract obligations exercise generic unallocation while
  package funding remains subject to its dedicated correction workflow.
- Added isolated synthetic SQL coverage of fixed-contract invoice payment, replay,
  checkout fencing and expiry, unallocation, explicitly dated refunds, paid-void
  refusal and exact backup/erase/restore. Fresh PostgreSQL 17 acceptance returned
  `COACHING_SUCCESSOR_TARGETED_ACCEPTANCE_OK`; field inventory check and four
  inventory tests passed. SQL fixture currency is USD. No DDL or generated contract
  changed.
- Website group joins and closes and MCP now share strict dated membership schemas,
  exact reviewed mutation RPCs and as-of/history reads. The teacher editor collects
  inclusive dates, reason, revision and confirmation; workplace enrollment is not
  silently created. New contract tests and browser/MCP replay, history and owner
  isolation evidence are included.
- On the previous head 6ad806a, workflow 47236358262's targeted artifact shows
  successful SQL, HTTP, exact generated contract (132 tables, 1,460 columns,
  23 enums), and production build; 10/12 browser cases passed. The two actual
  failures were an omitted group-history read-only classification and a prohibited
  direct group enrollment fixture insert. Both are corrected in source, pending
  new hosted evidence. Older broad regression group calls and remaining legacy
  fixtures still need migration. Strict parity remains blocked on 18 partial
  surfaces. No acceptance gate, protected baseline, permit, lock or release state
  is changed.

### 2026-12-04 reviewed dependent memberships and civil-date lifecycle

- Shared website/MCP workplace-end contract now requires an explicit revision,
  audit reason, request key and confirmation, and supports the exact ordered
  dependent-group closure plan returned by SQL. The UI presents the group
  changes and requires an additional review acknowledgement.
- Membership/slot blockers, archive closure and reactivation use the owning
  workplace civil date. Reconciled the retained student capacity and bulk
  lifecycle guards in the assembler instead of editing the protected baseline.
  Cancelled unstarted periods are not historical enrollment evidence.
- Native synthetic acceptance now rejects missing/duplicate dependent reviews
  without mutation and verifies atomic current-group end, future-group
  cancellation, replay, history, and archive/reactivate in workplaces on
  opposite sides of the date line. Full fresh PostgreSQL 17 acceptance and
  backup/erase/restore passed; deterministic draft inventory and all four
  inventory tests passed. Exact field shape is unchanged.
- Ported group join arguments across 13 regression files plus the dedicated
  group and gateway cases; fixed the preceding targeted browser failure's
  pending coach invoice source to record instructor work explicitly. At
  97a834a, workflow 47241279122 recorded 11/12 targeted browser cases passing;
  new full hosted evidence remains outstanding. Older raw gateway and daily
  fixture contracts and other legacy regression paths are still incomplete.
- TypeScript, localization (3929 keys per locale), seven direct schema
  assertions, and lint without errors passed. Strict parity still reports 18
  partial route surfaces and 27/29 parity guard tests passing. The two strict
  acceptance guards remain red. Do not change the parity evidence status,
  protected baseline, freeze lock or release permit on this evidence alone.

### 2026-12-04 daily lesson and observation adapter checkpoint

- Ordinary completion accepts independent reviewed instructor outcomes and
  evidence in the shared website/MCP completion contract. The local draft
  retains these fields without retaining approval. No inference from student
  attendance or planned duration is introduced. Combined material completion
  still retains existing instructor evidence; the UI makes this limitation
  explicit rather than silently dropping an entered instructor decision.
- The older website attendance action now uses the same canonical single-row
  observation service as delegated MCP. Omission of actual fields preserves
  prior observations. Unmarked rows require explicit selection; changing
  attended status to non-attendance requires a separate confirmation;
  cancellation evidence is reviewed in the dedicated inspector.
- Daily lesson close, missing attendance, preparation and professional
  day-end review fixtures use signed native lesson/group commands and
  isolated synthetic owner-confirmed cleanup. They retain their evidence
  identifiers and require hosted browser verification. Older other gateway
  callers still need migration. Targeted successor browser case now
  exercises ordinary completion and note-only correction through website
  and MCP with exact replay and preserved video/duration evidence.
- Fresh isolated PostgreSQL 17 targeted acceptance, backup/erase/restore,
  all four inventory tests, 12 direct Node schema/adapter assertions,
  TypeScript, localization (3941 keys per locale) and lint (zero errors,
  eight warnings) passed. Vitest on aiserver exits 132 before tests;
  hosted Vitest remains mandatory. Strict parity remains 18 incomplete
  surfaces (27/29 static guards). No schema or generated contract changed.
  Prior head f464850 hosted runs were queued at the final check; no new
  browser pass is claimed. Protected baseline and release state unchanged.

### 2026-12-04 atomic combined completion checkpoint

- Combined Daily completion now accepts independent instructor evidence and
  an explicitly reviewed material-content revision in the shared browser/MCP
  contract. Catalog revision and content revision are checked under the same
  material lock; the selected content is pinned in both the lesson link and
  learner teaching evidence, including explicit retrospective confirmation.
  External references do not establish verified external content.
- The transaction keeps the original booked civil date for this workflow,
  uses the canonical observation writer, preserves unknown instructor facts,
  records taught evidence only for explicitly selected attendees, and makes
  no financial posting or mastery inference. Changing the reviewed instructor
  decision or content revision changes the request hash.
- Exact recovery orders material evidence after frozen session participants
  and workplace enrollments so the retained validation trigger remains active.
- Synthetic PostgreSQL acceptance verifies stale catalog/content rejection,
  invalid instructor evidence, rollback after a material-link constraint
  failure, exact replay, later material edits preserving pinned evidence,
  and complete export/erasure/restore. All four inventory tests passed.
- The material completion browser regression now exercises instructor
  evidence, content revision, lost-response replay and independent readback;
  it is included in targeted hosted acceptance. Parity remains partial
  until actual browser/MCP evidence passes.
- TypeScript, localization (3942 messages per locale), ten direct combined
  command assertions and lint (zero errors, two warnings) passed. The RPC
  type declaration was mechanically reconciled with the fresh PostgreSQL
  catalog signature, not regenerated by the official Supabase CLI; the
  unchanged exact hosted generator comparison is still mandatory.
  Static parity guards: 27/29; strict gate: 18 incomplete surfaces.
  Local Vitest has the previously documented native runtime failure.
  Hosted runs for the preceding head were still queued/pending at review.
  No activation, merge, release approval or protected baseline change.

### 2026-12-04 hosted acceptance reconciliation and Home attendance

- Hosted run 47249111626 on exact head 742f2b7 passed native SQL, HTTP,
  exact official generated contract (132 tables, 1460 columns, 23 enums)
  and production build. Targeted browser: 12 passed, one timed out in
  combined close. Full browser regression: 308 passed, 181 failed.
  Independent acceptance, E2E and strict CI were red; adaptive Home/calendar,
  security history, baseline backup/restore and Compose smoke were green.
- Fixed the underlying Home attendance relationship: successor attendance
  references frozen participants rather than a direct session FK. The shared
  dashboard query now traverses the exact nested owner-scoped relationship,
  validates cardinality and student identity, distinguishes no decisions
  from cancellation, and fails closed on inconsistent evidence. Added an
  actual PostgREST HTTP assertion and direct summary tests, plus targeted
  missing-attendance, ordinary close and day-end browser cases. The combined
  close test checks the actual queue response before following the link.
- Migrated additional learner/material history, student rename and teaching
  memory, ad-hoc and gateway fixtures to explicit native session/attendance
  input or confirmation; repaired synthetic owner cleanup for homework,
  learner evidence and material library. Full regression still needs many
  legacy fixture and production consumer corrections. No evidence status
  promotion or privilege relaxation.
- Typecheck, translation catalogs (3942 keys per locale), eight direct
  attendance summary assertions, focused lint (zero errors, one warning),
  diff check and pre1 final-cutover source audit passed locally. Strict
  parity remains 18 partial surfaces (27/29 guards). The new HTTP and
  browser cases still require hosted evidence. Native schema unchanged.
- Production remains blocked on complete exact-head acceptance, independent
  schema/recovery evidence and protected transition approval, followed by
  the separately verified production cutover plan. No production access,
  changes, migration or deployment performed. Worktree disk headroom
  approximately 5.9 GiB; avoid disk-intensive local builds until headroom
  returns under host policy.

### 2026-12-04 instructor readback and material library acceptance

- Hosted run 47277238272 on exact head 8d4f79f passed native SQL, HTTP,
  official generated types and production build. Focused browser acceptance
  improved to 15/16 and full regression to 329/489 (160 failures).
  Lesson close lacked instructor evidence on the shared details read.
- Shared lesson discovery now returns instructor outcome, note, origin,
  recorded timestamp and service-date basis. Browser/MCP readback and
  authenticated backup assertions cover this evidence. Backup parsing
  accepts valid PostgreSQL UUIDs without requiring RFC version bits,
  preserving strict owner checks and rejecting malformed identifiers.
- Ported homework, archived recovery/choices and teaching-memory fixtures
  to native material/attendance contracts, explicitly dated synthetic
  history and owner-confirmed erasure. Corrected the learner-evidence
  display expectation to the pinned civil date. Added these daily cases
  to focused acceptance using independent synthetic identities.
- Material-library synthetic SQL now verifies the native exact-account
  backup, denial of client restore, digest and owner guards, corrupted
  membership rollback, erasure, restore, replay and complete revision-
  preserving readback. The separate frozen-baseline test branch remains
  for pre-activation checks; it was not re-executed locally this batch.
  No production compatibility writer or privilege bypass added.
- Native PostgreSQL 17 isolated synthetic acceptance, material-library
  functional SQL, capacity (2,000 collections, 100,000 placements,
  five-second read budgets) and actual two-session lock race passed.
  The race used the exact script with a temporary socket-only adapter
  instead of Docker; no live database was contacted. Four inventory
  tests, typecheck, localization, focused lint (one existing warning),
  five direct backup assertions and final-cutover source audit passed.
- Hosted exact-head acceptance remains required. Strict parity remains
  incomplete (18 partial surfaces at preceding head); broad regression
  and independent acceptance are not green. Local Vitest native-runtime
  limitation remains. No schema changes, activation, merge, production
  migration or deployment. Complete acceptance and protected cutover
  authorization are mandatory before redeployment.


### Checkout claim generation and rejected-attempt reconciliation

A claim is serialized with the existing owner lock and compares the last
attempt identity from the provider-create snapshot. A new generation has a
strictly increasing attempt timestamp. A losing or stale provider session
is recorded as rejected, without publishing its link or representing a
receipt; the same provider ID cannot later become an accepted link even
after the winner expires. Only exact durable rejected readback allows
automatic expiry, with exact unpaid provider identity re-read before and
after the expiry request. An ambiguous or missing claim receipt never
authorizes expiry. Successful expiry of the rejected attempt records
rejected_expired; failed expiry remains reviewable by the signed owner
without exposing its URL. The same checkout review/cancel operations and
browser controls handle these attempts even if the document is settled or
voided. Unresolved rejected attempts block new link creation without an
existing winner, exact restore and owner erasure. A lost provider-create
response before its session identity is known still requires provider
reconciliation; no receipt is invented for unexpected paid rejected links.
Native synthetic acceptance proves immutable rejection, winning claim
preservation, refusal to post cash from rejected links and late stale
generation refusal after expiry. No baseline/lock/manifest activation.
The provider race and accounting fixtures use reviewed native invoice
and cash operations, including explicit expiry before manual settlement.
Exact generated types and hosted browser/MCP acceptance must be captured
for the new candidate before claiming parity or permitting release.


### Reviewed completed-roster corrections

The existing roster correction command now accepts explicitly reviewed
historical corrections as well as scheduled ones. Only same-owner learners
with verified original-date workplace/group eligibility may be added. It
does not alter class membership or infer a newly added learner's attendance
or price. Removed marks retain the complete canonical attendance audit; the
roster audit additionally preserves exact removed participant rows, including
membership pins. Close-time financial terms remain immutable, with the
same-owner learner/session constraints and deferred proof of either current
roster membership or audited removal. Re-added historical learners require a
new reviewed terms selection before financial use. Material, note, exact
agreement, used make-up and posted financial dependencies block unsafe
changes (including additions that might change instructor earnings). The
trusted restore path checks preserved roster provenance and rolls back an
orphaned historical terms import. Website and MCP share the strict native
schema, exact revision checks, privacy-gated audit, and replay contract.
The candidate remains inactive and requires regenerated exact catalog types
and hosted browser/MCP verification. No protected baseline or lock changes.

### Exact catalog and capture/regeneration parity checkpoint

The independently generated targeted/regression artifacts from hosted run
47353011072 for candidate ccebfe9ea98c98b5cec12153cb340ecf90d81cf3570dff0be73d5b8bf79ddc0c
match byte for byte; both passed native SQL acceptance. The generated
contract has been synchronized and verified against 132 physical tables,
1,461 columns and 23 enums. The earlier browser gates stopped at the
generated-type comparison. No DDL or protected baseline changes in this
batch.

Date-only capture now resolves actual and projected canonical Calendar
bookings with exact complete roster and venue-date enrollment. It returns
the existing lesson or projected identity for read-only review, rather
than claiming a fresh ad-hoc lesson can be written into the occupied
interval. The website links to the existing Calendar review; MCP receives
the same booking identity and instructions to refresh and review before
materialization. An explicit-time preview checks projected as well as
materialized intervals. No attendance is inferred. Preserve the approved
native fold policy (earliest real instant), never offer ambiguous new
booking creation, and refuse nonexistent local-time rules. Test fixtures
now use one canonical group recurrence and separate nonoverlapping
intervals; retain original scenario IDs and negative coverage. The
invoice regeneration adapter validates the exact shared reviewed input
before owner access, including rejecting body invoice ID overrides. Rate
regeneration tests use frozen terms, explicit re-review, pending invoice
source recipes and one actual posted debt after approved synthetic delivery.
Focused direct Node adapter checks, typecheck, lint, localization and source
audit passed; the updated hosted browser scenarios still require execution.

### Hosted regression reconciliation checkpoint

Exact head 9128c41eaf4307cea2763d41f43da267012d5e90 (run
47562120954) passed generated contract, native SQL/HTTP and application
build; focused browser acceptance was 38/39 and full regression 393/491.
The focused failure was a test removing the revision field from only
one side of the comparison. The wider synthetic regression also exposed
the read-only projection's rejection of valid PostgreSQL UUID bit
patterns in seed records. Parse stored identifiers as GUIDs while
retaining strict native write validation, ownership, revision and
collision guards. New regression coverage includes malformed identifiers
and collision checks with seeded-style IDs.

Ported generation and regeneration receipt races to real native period
obligations, retaining same-key replay, distinct-key duplicate rejection,
late invalid-source rollback and immutable amounts. Migrated tenant
receipt/refund, attendance/cancellation, archived funded credit and
backup review fixtures to the exact native contracts. The full-backup
tests explicitly prove that neither browser nor delegated MCP can apply
a backup to a live account; exact trusted fresh-target restoration
remains an independent SQL/operator acceptance gate. The prior
regression count is not a claim that the new head passes these tests.
No DDL, protected baseline, lock, manifest or acceptance thresholds were
changed. Local typecheck, lint, focused direct Node projection checks,
gateway tests and final source audit passed.

### Finance regression migration checkpoint

Hosted run 47574488172 for ae2c7a4ea8b4e33835cf1c631b9e274cd0c5a72e
passed 42/43 focused and 408/491 full browser scenarios (15 fewer
failures than 9128c41); adaptive Home/Calendar, Compose, backup smoke,
and security history audit passed. The focused failure was a shared
seed-teacher login in a non-seeded targeted run; the fixture now creates
its own isolated teacher. Reuse the existing delegated session in the
event fixture, isolate the participant cancellation test, and verify
opaque historical portal denial rather than an out-of-scope disclosure.

Migrate the independent ledger, compensation agreement, dated
compensation and credit adjustment tests to authenticated native
commands, with exact web/MCP readbacks and reviewed mutation replay.
Verify eight learners do not multiply instructor hours, close-time
terms remain pinned until explicit review, version lineage and
effective closures preserve posted historical debt, missing payer
blocks positive posting, and a fixed calendar-month amount requires
the entire month. Credit tests separate paid source lots from noncash
grants and require real allocation before transfer. The successor
intentionally requires compatible same-workplace packages: test
cross-workplace denial and compatible transfer, including preserved
funding provenance, exact grouped refund, and replay. These are
migrated acceptance fixtures, not evidence of passing hosted tests
on the new head. The remaining legacy compensation UI, credit
redemption lifecycle, recurrence and security fixtures still require
migration/verification. No DDL, baseline, acceptance threshold or
production changes. Local PostgreSQL 17 full candidate installation
and synthetic acceptance, inventory, typecheck, lint, gateway
contract checks and cutover source audit passed.

### Portal civil-date and period settlement checkpoint

Hosted run 47580600752 for 56b5d0a7fe31db2ed8a3818d05bf90e8b20e415a
passed exact generated contract (132 tables, 1,461 columns, 23 enums)
and all 49 focused browser/MCP tests. Full regression was still running
when this batch was prepared. Do not cancel it by pushing prematurely.

Correct the actual portal calendar and invoice scope discrepancy:
current enrollment uses the teacher calendar date, contact relationship
uses the UTC civil date, and occurrence projection uses venue civil
dates. Preserve all existing owner, active relationship, revocation,
finance proven-enrollment, and exact invoice attribution checks.
The calendar adapter accepts stored PostgreSQL GUIDs while retaining
strict response field validation. Changed-scope denial is opaque 404;
unavailable projection is 503, not a generic unhandled 500. A synthetic
SQL regression checks both calendar and finance scopes with teacher
and venue on opposite sides of the date line, then rejects both after
the teacher's local day changes. Full candidate installation and
synthetic acceptance passed locally in isolated PostgreSQL 17.

Port month-end discovery and actuals to reviewed native terms and
obligations, including explicit base and hourly extra, separate
participant charge, corrected and allocated balances, currency and
venue scope, mobile keyboard review, and no implicit posting. Added
both cases and dated portal membership to focused hosted acceptance.
New browser cases are not yet independently verified. Candidate
digest changed only for the two read routine bodies; no physical
catalog or RPC signature changes. Protected baseline, manifest and
transition approvals remain unchanged. Local typecheck, lint,
calendar adapter checks, gateway contracts and field inventory passed.

### Instructor terms website parity checkpoint

Both preceding 56b5d0a hosted focused jobs completed successfully;
the full regression in run 47580600752 finished 417/491 (74 failed,
nine fewer than ae2c7a4). The strict source gate remains 120/138.

Native Billing previously exposed obligation calculation and posting
but lacked the explicit instructor terms re-review available in MCP.
Add a dedicated reviewed instructor-terms action using the same
terms.preview and terms.commit contract, exact session identity,
prior/proposed version and payer, service date, reason, confirmed
digest and stable retry key. Selection changes invalidate the preview;
the latest snapshot is selected for subsequent obligation calculations.
No terms review posts obligations or receipts. Localized en/he/ru.

Port exact session, group precedence and exact participant sponsorship
regressions to native frozen-term review, stale/cross-session digest
denial, posted-history protection, browser lost-ack replay, group
venue-local dates and unrelated payer invoice source isolation.
The predecessor's retired forms and mutable agreement updates are
not retained; revised browser scenarios need hosted acceptance.
The previous portal/period batch is now safe to push together with
this source-only batch. No protected baseline, manifest, lock,
acceptance threshold or production change. Typecheck, lint, 12
gateway contract tests, 3,956 locale entries and cutover audit passed.

### Native credit lifecycle and expiry parity checkpoint

Pushed head 848d7720244355f70431bbc92b3e9ab3e10bd2f7 is undergoing
both hosted successor runs (47583917893 and 47583914808).
Preserve the active full regressions before pushing the next batch.
The last completed full regression remains 417/491; no new passing
hosted count is claimed.

Preserve the three existing credit lifecycle scenario identities
while replacing retired invoice-backed entitlement fixtures with
native reviewed purchases, actual cash and allocations, prepaid
terms, explicit coverage and append-only settlement returns.
Exercise concurrent same-key browser DELETE / delegated MCP return,
stale and unreviewed denial, original expiry immutability, foreign
scope isolation, and the rendered Student Finance return workflow
followed by native replay. Confirm a draft, sent or void invoice is
not funding evidence, and an allocated fully funded purchase is
spendable. The paid invoice remains a sent document with a settled
balance; settlement is not a mutable invoice workflow status.

The professional expiry scenario now creates real native grants
and an unfunded paid package; exact effective expiry extensions,
forfeiture, future start, archived learner, other workplace and
unfunded exclusion remain covered. Historical membership fixtures
remain restricted to the disposable database. Both credit-specific
HTTP adapters now preserve the shared machine-readable error code
for website/MCP comparison. Add four scenarios to focused hosted
acceptance. Typecheck, lint, localization, 12 gateway checks,
cutover audit and focused direct Node service checks passed.
No DDL, baseline, protected manifest, lock or release policy
changes. New browser scenarios require hosted execution.

### Recurring compensation and ledger accessibility checkpoint

Hosted targeted run 47583917893 for 848d772 completed 52/55.
All three failures timed out at the rendered Billing Action selector
(exact lesson instructor review and both period-end scenarios). Add
explicit localized accessible names to the action and dependent review
controls, and select the named combobox in the tests. Keep the
rendered browser requirements; the fix is not yet hosted-verified.
Shared lesson discovery/detail now exposes the preserved original
rescheduling date alongside the series root and occurrence date.

Migrate the three remaining private-series/bridge/make-up compensation
scenarios to reviewed native agreements and durable series identity,
actual materialization and reviewed rescheduling, immutable snapshots,
exact-over-series-over-workplace precedence, explicit version closure,
payer validity and scoped obligation approval. No direct protected
lesson writes or predecessor compensation interface are retained.
Learner absence is not instructor nonperformance: explicit observed
no-work produces zero earning; explicitly reviewed work is payable
under the configured instructor policy. The make-up scenario verifies
a consumed entitlement and a single reviewed earning only for taught
work, with no inferred receipt. The new scenarios join the focused
hosted suite. Typecheck, lint, locale checks, twelve gateway tests
and source cutover audit passed; no new browser pass claim.
The two full regression jobs on 848d772 remain active; retain the
credit batch and this batch locally to preserve those runs.
No DDL, baseline, manifest, lock, release gate or production changes.

### Recurrence cancellation acceptance checkpoint

Both 848d772 successor runs have completed; run 47583917893 reported
415/491 full browser cases (76 failed, versus 74 on the previous
commit), and 52/55 focused cases. The two earlier local commits
remain unpushed. Source strict parity is still incomplete.

Retain the five cancellation/move regression identities, using real
native series creation, read-only calendar and professional review
commands rather than privileged fixture inserts into protected rules.
Exercise exact original-date cancellation, concurrent same-key replay,
immutable audit and revocation, conflict with an existing booking,
retained series root across a terminal split, one-date rescheduling,
and DST gap/fold refusal. The predecessor's direct malformed/legacy
fixture writes are no longer a supported synthetic setup path;
direct mutation denial is tested instead. Add the five scenarios to
focused hosted acceptance. The existing independent professional
cancellation and move suites remain unchanged.

Map known schedule conflicts during restoration to an explicit 409
on both professional website and MCP adapters instead of a generic
503; missing active rule/local-date conflict likewise requires
review. Direct Node adapter checks, typecheck, lint, localization,
12 gateway checks, and source cutover audit passed. No hosted pass
claim for the new local batch; no schema, release gate, manifest,
lock, or production changes. Keep the accumulated batch local
until the remaining parity work is ready for the requested combined
push and verification.

### Terminal series and civil-time regression checkpoint

The latest completed source job for 848d772 reports 659 passing
unit tests (one skipped); the only failed source step is the
intentional strict parity gate with 18 incomplete surfaces.
The full browser evidence remains 415/491 on that pushed head.

Port both terminal-split scenarios and the canonical local-date
holiday scenario to real native series/lesson operations. Reviewed
future edits preserve every materialized lesson, including scheduled
ones; they do not delete/recreate drafts or automatically materialize
new dates. Verify read-only preview, changed lesson-note digest,
collision rollback, concurrent replay, exact retained series root,
unchanged cancellation audit, and explicit materialization after
the reviewed edit. Verify gap/fold rejection and the changing UTC
instant of a fixed New York wall time across spring DST, plus an
explicit holiday cancellation and rematerialization preserving IDs.
All three original scenario names remain, and these tests are
included in focused hosted acceptance. The professional recurrence
adapter maps native invalid-field errors to a reviewable 400.
Local typecheck, lint, locale checks, twelve gateway tests, cutover
audit and direct adapter error checks passed. Hosted execution is
required for the new cases. No schema or protected gate change.
Keep the accumulated commits local for the requested combined push.

### Current membership and reviewed recurrence batch

The predecessor's enrollment reporting used teacher-calendar days, but
the successor's gateway writer, dated group eligibility, roster and
lifecycle routines use venue civil dates. Current scoped guest membership
must use the same workplace calendar, including creation, issue, page,
calendar/finance projections, RSVP and reported cancellation. Teacher
timezone changes alone do not create or remove a current membership.
Contact relationship validation retains explicit active links; finance
still requires verified enrollment provenance, exact student, venue and
payer scope. Reported cancellation also requires the frozen lesson's
original service-date coverage; it does not infer teacher attendance.
This intentionally supersedes the earlier teacher-calendar portal
checkpoint, without rewriting existing dated intervals or lesson zones.

Website and MCP workplace join share the exact required idempotency key
and one owner-locked SQL transaction, with durable cross-interface
receipt and current interval identity. Existing current enrollment
replays; a future-only interval is a conflict, not a successful current
enrollment. The retained old direct website writer was removed, and
the web form retries the same key after an uncertain acknowledgment.
Synthetic PostgreSQL acceptance verifies the current venue day ahead of
the teacher calendar, exact cross-client receipt, no mutation on future
conflict, current portal calendar and finance authorization, and unchanged
grant scope across reporting timezone changes. It denies access when
the venue date precedes the recorded start.

Port the accumulated scoped/weekday recurrence and financial-history
retirement scenarios to native commands while retaining every existing
test identity. Current materialized rows and cancellation evidence
remain protected; unmaterialized rules can be reviewed and changed.
The full candidate and synthetic SQL acceptance passed in isolated PG17,
field inventory four tests passed, gateway thirteen tests passed,
TypeScript/lint/localization/cutover source checks passed. The candidate
digest changed for routine bodies, not physical relation or RPC shapes.
Hosted exact-head acceptance and independent catalog/restore are still
required, and no strict parity entry is promoted. Keep protected baseline,
manifest and lock unchanged. All accumulated work remains local pending
the requested combined delivery.

### Explicit cancellation notification parity

Single attendance, batch attendance and reviewed lesson-close commands
accept explicit notifyFamily only for teacher_cancelled. The native
transaction binds one currently consented active recipient and the
exact cancellation revision, queues a deduplicated outbox intent, and
returns the count of intents queued. Missing or ambiguous recipients
reject atomically rather than infer a recipient or broadcast. Default
attendance does not send messages. Private notes, reasons and raw
recipient addresses are excluded from the intent. The website provides
localized opt-in controls with stable retry keys. Delivery revalidates
the bound contact, consent, address digest, cancellation revision,
and lesson time/zone; no substitute recipient is chosen. SMTP remains
at-least-once in the acceptance/acknowledgment failure window.

The disposable PG17 full candidate acceptance (including restore)
passed after this change. Twelve mocked worker scenarios passed using
a direct Node harness for the test bodies; the host's Vitest executable
failed with an illegal instruction, so standard runner acceptance is
not yet established. TypeScript, ESLint, thirteen gateway checks,
field inventory, locale and source cutover audit passed. The new
authenticated browser/MCP cancellation scenario is included in the
focused hosted suite but has not run on this head. No real emails sent.

Candidate SQL SHA-256:
22cd03e9cf991909555a4076feb0f2dff522fb696b9817e21b511ce94d110c52.
No protected baseline, activation, parity gate, production deployment
or data migration changed. Combined delivery remains pending full
regression, exact-head hosted acceptance and independent restore.

### Portable training and historical recovery

The native exact owner backup is a secure website download; model
analysis exports (JSON and paged CSV) now additionally omit structured
private lesson notes and their nested audit snapshots. The full owner
backup retains those fields. The portable chess and staged historical
attendance browser scenarios use complete native snapshots, actual
catalog/library/plan records, exact shared previews, and explicit
operator-only restore refusal; they no longer expect sparse live
overwrites. The legacy MCP integration backup assertions use the same
contract and bounded responses.

Expand positive SQL recovery evidence with a real typed game, pinned
assignment, library placement, two training plan revisions, dated and
aggregate historical evidence, and corrected cancellation and private
note audit history. The independent fresh-target restore runner now
requires those nonempty source categories before comparing all domain
rows. Full candidate installation and transactional synthetic restore
passed in disposable PostgreSQL 17, using mmap dynamic shared memory
after a local shared-memory startup error. No authorization changes
were needed to inspect audit tables: the fixture reads the existing
authenticated backup projection instead of granting direct access.

Typecheck, lint, four inventory tests, thirteen gateway tests, cutover
source audit and direct Node redaction/preview checks passed. New
browser scenarios and independent fresh-target Supabase/Storage restore
still require exact-head hosted execution. The schema digest remains
22cd03e9cf991909555a4076feb0f2dff522fb696b9817e21b511ce94d110c52.
Strict parity is not promoted, and no production or protected baseline
change is authorized. Retain the accumulated implementation locally
until the remaining batch is ready.

### Historical earnings and relationship workspace parity

Expose historical archived payer identities in the Billing read-report
selector and historical record labels. New receipt/period-review/split
payer options retain their existing active-account restriction. Changing
from a report to a write action clears an archived payer selection.
Native earnings regression now records exact frozen terms, explicitly
reviews four changed occurrence rates, rejects stale preview hashes,
posts obligations, records and allocates a real synthetic receipt, and
checks current corrected/allocated/outstanding balances. It also checks
read-only delegated reporting and archived payer filter behavior in the
rendered workspace.

Student relationship choices previously used the teacher reporting day,
despite venue-day enrollment and portal authority. Use owner-scoped,
active learner/venue choices and each workplace's civil date, including
inclusive endpoints and cancelled period exclusion. Historical report
filters and teacher reporting date remain separate. The existing dated
portal scenario now checks the rendered payer workplace choice before
and after reviewed enrollment ending. Three direct Node test scenarios
passed, including 510 historical rows preceding the active interval,
archived learner exclusion and foreign learner exclusion. Standard
Vitest and browser runner acceptance are still required.

Migrate remaining earnings-summary, student historical-material deletion,
calendar cross-tenant and free Personal group scenarios to valid native
commands. Retain actual history protection and exact foreign-scope
denials, rather than allowing malformed legacy requests to count as
authorization tests. Add relevant files to the focused hosted suite.
Typecheck, lint, localization, thirteen gateway checks and cutover source
audit passed. No SQL schema or release gate changes. These browser
scenarios are unverified on the accumulated head; strict parity remains
incomplete. Preserve the combined local delivery and production state.

### Archive credit review and scoped portal finance

The archive/reactivation UI now exposes native remaining and funded
quantities, unit semantics, allocated funding, purchase amount and
effective expiry rather than only a package count. Retained funded
quantity is not a promise that an expired or archived entitlement can
be redeemed. The lifecycle tests exercise a paid, expired purchase
funded by a real recorded and allocated receipt, an unpaid purchase,
dated membership closure, same-day cancellation, exact cross-surface
replay, and foreign scope denial. Cancelled same-day enrollment alone
is not proof of a previously attended workplace. The expanded native
PG17 acceptance passed with two opposite civil calendars and exact
credit preview readback after archive and reactivation.

Migrate the workplace cancellation policy and venue calendar tests
to native reviewed writes, exact revisions and frozen lesson timezone.
A sparse legacy restore cannot fabricate cancellation evidence.
Migrate the two portal invoice scenarios to native obligations,
explicit contact consent, real document approval, isolated synthetic
trusted delivery and recorded allocation. Mixed venue, unrelated
learner/payer, instructor earnings and draft invoices remain
nonvisible. A synthetic verified checkout is expired through its
exact trusted command before fixture erasure. No live provider traffic
or email delivery is involved. Browser cases are included in focused
acceptance, but have not yet been executed on this accumulated head.

Typecheck, ESLint, 3,968 locale entries per language, 13 gateway tests,
four inventory tests, cutover audit and full disposable native SQL
acceptance passed. No production SQL or schema digest changed.
Strict parity is not promoted. The remaining prior security and
integration regression fixtures still require reconciliation and
exact-head hosted verification before release.

### Combined verification batch

The atomic lesson/chapter transaction now projects the nested evidence
receipt as replayed on exact outer replay without executing either writer
again. The full disposable PostgreSQL candidate acceptance, including
the new chapter identity/count/replay assertions and synthetic restore,
passed. Group capacity, dated roster, teacher isolation, archived lesson
recovery and platform financial receipt tests were migrated to valid
native commands. Their browser execution is still required.

The accumulated local implementation is submitted as one construction
branch verification batch rather than continuing to accumulate untested
browser migrations. Latest candidate digest:
4ef82fb1347708a06425148c8e7d0c1719493105a1a22c387cd667afe6431640.
Typecheck, lint, 13 gateway checks, locale checks and source cutover
audit pass. Independent fresh-target restore, generated catalog evidence,
full browser regression and strict parity remain acceptance requirements.
No change to protected baseline, activation manifest, lock, main or
production. This push is for verification only, not cutover approval.

### Lesson timeline and invoice editor verification follow-up

The 8d0b562 combined construction-branch source job reports 674 passing
unit tests, one skipped. Its strict inventory step correctly rejects
the 18 partial surfaces. Fresh-schema targeted and regression jobs
remain in progress at this checkpoint; no promotion is claimed.

The admin lesson timeline now uses each returned frozen sessionTimeZone,
not the current venue timezone, and labels the sum of listed booked
non-cancelled durations as booked rather than actual instructor time.
The native invoice editor exposes an explicit cancel-draft-edit action.
The website smoke and secondary detail workspace tests exercise dated
group enrollment, independent instructor observation, native cancellation,
and immutable posted invoice sources with discard and reviewed note
changes. These tests compile; rendered acceptance remains outstanding.
No SQL or activation change. Preserve this local follow-up until the
running combined batch yields exact-head evidence.

### Hosted regression follow-up

Exact construction head 8d0b562, Actions run 47596204396: full browser
regression 460 passed / 32 failed, targeted 94 passed / 23 failed.
The focused runner omitted the synthetic seed teacher used by several
shared-seed tests; both suites now install the same disposable seed.
Follow-up corrects composite participant ordering, report locator
scoping, reviewed enrollment keys, isolated lesson-completion and
read-only payer contexts, exact-session payer selection, closing a
cancellation before reading make-up eligibility, and explicit UTC
settings in the archived-recovery quota fixture. Local typecheck,
ESLint, locale validation, 13 gateway tests and source cutover audit
pass. These follow-ups require fresh hosted verification; no test
failure has been counted as a pass. The strict parity inventory and
independent restore requirements remain unchanged.

### New-coach archived recovery calendar

The archived-student recovery transaction uses the existing product
default America/Chicago when the teacher has no settings row, consistent
with the application policy and database column default. Explicit saved
timezones remain authoritative and invalid values are rejected. No
implicit settings write is introduced. A separate synthetic new coach
with no settings row now exercises historical enrollment, archive,
explicit scheduled reactivation, and exact replay. Acceptance verifies
one lesson, one new membership period, preserved historical enrollment,
and no created settings row. Full disposable PG17 synthetic acceptance,
four static inventory tests and the source cutover audit pass. Candidate
digest b4beb6bda830123e937f74aec400e4b425ad3703e7cfa9b39951eb5389af53b2.
No relation, function signature, privilege or activation change. Hosted
acceptance on this follow-up remains outstanding.

### Cancellation finalization and report parity

The cancellation-policy browser scenario now explicitly closes each
reviewed lesson and confirms contact-reported cancellation evidence
before checking redeemable make-up credits. It checks no credits exist
before closure and compares frozen cancellation terms, funding-independent
eligibility and expiry after closure and exact cross-surface replay.
The holiday recurrence case expects the native 409 enrollment-coverage
conflict for another owned venue. The workplace report scenario uses an
isolated coach and a relative future date; its shared service output is
compared exactly against the delegated report tool. Typecheck and lint
pass; new browser assertions are not yet executed. Source regression on
458cb5d failed specifically at the unchanged strict parity gate.


### December 6 parity evidence and regression follow-up

The named structural evidence checker now recognizes the canonical imported
isolated-teacher Playwright fixture and confines evidence to the matching
test. It retains the MCP invocation, website request and assertion checks;
six focused checker tests pass. All three previously missing references are
recognized, and the ordinary inventory audit passes. The strict parity gate
still correctly rejects 18 incomplete teacher surfaces, including its two
strict acceptance assertions in the guard-test suite.

The new recurring-series editor defaults to the selected venue's local
civil date and matching weekday; editing an existing series retains the
next-occurrence default. The finance immutability E2E now captures its
baseline after all learner fixture creation; its full ledger, frozen roster,
lesson and invoice-item equality assertions remain intact. The existing
venue and finance E2E cases must run on the exact new head before acceptance.
The final pre-v1 source cutover audit passes; no protected baseline, lock,
activation or production changes were made by this follow-up.


### December 6 owner-scope and authenticated fixture follow-up

The inactive successor series split/retirement writer now distinguishes an
unavailable slot (including a foreign owner's slot) from stale or nonterminal
owned series. The frozen attendance writer distinguishes an unavailable
participant from a repeated participant in a batch; no authorization or write
privileges were broadened. The same existing shared website/MCP adapters
return their established not-found and conflict contracts. New transactional
synthetic checks cover foreign/missing slot equivalence, owned stale revision,
unchanged projection, unrostered attendance denial and unchanged lesson revision.

Deterministic assembly, field inventory and all four field-inventory tests
passed. A fresh socket-only PG17 instance with synthetic auth/storage schemas
loaded the complete draft and ran the entire synthetic acceptance suite
successfully (COACHING_SUCCESSOR_TARGETED_ACCEPTANCE_OK). The temporary cluster
was removed. Candidate digest:
bb0fa2777f732da5f2f699d58b75131786b549a44ea7040fa4cfc933c501fa98.

The delegated OAuth E2E now creates the foreign teacher's canonical lesson
through that teacher's own authenticated gateway, verifies the persisted
owner and note, then performs the existing cross-tenant denial assertions.
The lesson-completion form explicitly names its instructor-service select
for accessibility and the existing browser smoke. These browser changes
await exact-head hosted acceptance. Local npm installation succeeded, but
TypeScript and ESLint processes terminated with host illegal-instruction
errors; a JIT-disabled retry did not resolve the compiler failure. The
ordinary parity inventory and source cutover audit pass; strict parity
still requires acceptance for the same 18 partial surfaces. No source
activation, production change or acceptance promotion is claimed.


### December 6 targeted acceptance follow-up

Hosted targeted fresh-schema job 145985917167 on c1a3334 completed
115 passing and two failing browser cases. The foreign slot assertion now
matches the owner-scope 404/42501 contract already verified synthetically;
it also compares the website error code with the delegated MCP reply.
The delegated OAuth integration sends the required explicit confirmation
for a shared lesson-note update and reports a useful error if it fails.

The make-up editor keeps the source session's frozen timezone for historical
display, but uses the active source workplace's current timezone for a new
booking, matching the native writer. Its workplace is fixed by the credit,
not freely selectable; the editor displays the current workplace/timezone
and prevents booking if that active workplace is unavailable. The venue
context E2E now exercises an actual replacement booking across a timezone
change, exact UTC conversion, persistence, cross-client replay and credit
consumption. No database or activation change. Local structural parity,
cutover audit, locale checks and six parity-evidence unit tests passed.
Exact new-head hosted acceptance remains required; no partial route is
promoted and no release or production change is claimed.

### December 6 application parity evidence closure

The exact-head hosted targeted suite is green (163/163), with independent
restore; both full regressions passed 494/495 with only the old partial
registry assertion failing. All 138 teacher-business route families are
now evidenced and the local strict parity gate passes. See
[the current acceptance evidence and remaining adoption gates](ACCEPTANCE_EVIDENCE.md).
Historical construction checkpoints above are not current status. The
protected schema baseline and approval mechanism remain untouched.
