# Pre-freeze architecture review — 2026-12-03

**Status:** proposed design corrections, not a schema permit, implementation acceptance, or live cutover approval. Complete a single coordinated source review before resuming schema-dependent implementation. Do not open another competing DDL proposal.

## Evidence and scope

Reviewed accepted main `5eb030b293b44d68f3787c4e6457c68b8be33cf4` and construction head `a4829d2ff9270ba26e3eb11cf2ab67771fff6e89` (PR #290), their actual SQL, active OpenSpec tracker, selected writers/readers/guards, and latest completed candidate CI. Top-level pglast CREATE/ALTER-column inventory: 112 public tables at main, 129 in candidate, 111 retained, 1 retired (payments), 18 added. This is a static inventory, not a claim of verified semantics for every relation. Candidate focused CI passed 12 browser/MCP scenarios and an independent restore; complete regression was 292 passed / 197 failed, strict parity failed (run 47193982859). Subsequent uncommitted private-session implementation is excluded from the pinned review.

Retain the canonical teacher-owned student, workplace, group, session, participant, and evidence model. Keep planned/observed facts separate, typed location/defaults, dated versioned agreements, one canonical obligations/receipts/allocations/reversals ledger, invoice documents, funded entitlement lots and exact refund lineage. Preserve learning evidence, homework/attempts, plan revisions, materials/collections, rating-provider identity/provenance, contact grants, archived history and separate platform subscription/entitlement authority. Do not recreate the old payment/rate columns or compatibility writers. Existing useful workflows remain requirements.

## Mandatory target-design decisions before freeze

### 1. Date-effective group membership (physical gap)

Evidence: retained `group_enrollments` has IDs and created_at only; workplace enrollment alone has effective intervals. Scheduling/roster and period-calculation routines join group membership without an as-of date. A removed group member's previously completed roster is protected, but historical group reconstruction, future enrollment changes and monthly billing eligibility cannot be reliably derived from the current join.

Extend group membership to dated nonoverlapping intervals with an honest unknown-start origin where necessary; same-owner workplace/group/student references; explicit join, end, cancel and rejoin, revision and audit. Determine whether a group interval must be contained in one workplace enrollment or covered by contiguous eligible intervals. Freeze roster from effective membership at occurrence date, never retroactively rewrite observed or financially linked roster. Group membership must not silently create charges. Period terms explicitly specify eligibility, not merely existence of any current membership. Verify archive/reactivation behavior.

Acceptance: move student between classes mid-month, future join, leave/rejoin, retrospective capture, group billing review after departure; both transports and restore preserve exact evidence.

### 2. Planned calendar vs recorded lessons (contract and possibly physical gap)

Evidence: `app/(teacher)/schedule/page.tsx` materializes the next 56 days on page load. Native scoped recurrence review protects every materialized row and hardcodes replaceableDrafts/removedFutureDrafts to zero; weekday edit rejects any existing row. Consequently browsing the schedule can make ordinary recurring changes ineffective or impossible. Prior tests moved fixtures outside this horizon; that does not resolve the real user workflow.

Prefer read-only projected occurrences for future calendar display. Materialize only on explicit booking/commit, preparation needing durable references, observation, or other defined business event. Explicitly distinguish untouched generated plans from intentionally retained bookings/evidence if any eager materialization remains; use provenance and guarded replan/supersession, stable original-date identity, exact revision review. Never delete notes, homework links, attendance, external delivery, portal commitments, credits or finance. Reconcile existing recurrence/cancel/holiday/move and material links. No parallel session authority. Decide exact physical fields only after evaluating whether existing status/references/receipts safely distinguish these cases.

Acceptance: open real schedule, edit next week's time and weekday, confirm exact dates and effects; no change to delivered lessons, notes, frozen financial evidence or sibling occurrences. Repeat after lost response and simultaneous materialization.

### 3. Historical learning content (physical gap)

Evidence: material_teaching_evidence references material_id and observed stage, not immutable content revision. learning_material_edit_receipts records request hash and resulting revision, not prior typed content. Training-plan revisions exist but are not a version of each lesson material. Current material edits can change what earlier teaching evidence appears to mean.

Retain one stable material identity and version its substantive typed content (PGN/FEN, study/chapter reference, instructions, solution and relevant source identity), with immutable revision/snapshot on assignment/teaching evidence where material content matters. Pin exact version in new evidence; historical unknown is allowed and never fabricate an old revision. Pure tags/folder/name corrections need not imply new teaching content. Define content deletion/erasure and storage references. Reuse canonical material library, not a second library or file system.

Acceptance: teach a puzzle, revise its FEN/solution, keep the original version visible in historical evidence, use new revision in future assignments; preserve through backup and report generation.

### 4. Durable issued billing documents (physical/data contract gap)

Evidence: invoice_document_revisions snapshots totals/items/source references but ccp_coaching_invoice_snapshot does not contain the rendered issuer/payee presentation. lib/server/invoice-pdf-data.ts reads current billing account/contact locale/name and teacher business/payment settings when rendering. A previously delivered document can therefore be regenerated with different names, instructions, locale or values. Current balance is not the document as issued.

Pin the issued document version, required rendering fields, line quantity/unit and evaluated component presentation where meaningful, issuer/payee display identity, locale, currency/unit definition and issue date; preserve a versioned render payload and optionally protected exact PDF artifact/hash where required. Delivery claim refers to exact version/hash. Distinguish historical document from current balance statement; retain void/reversal and replacement history. Minimize contact secrets and addresses, retention/erasure and guest visibility; never embed provider credentials. No tax-document claims.

Acceptance: send document, change account name/teacher settings/locale, record partial payment, retrieve original issued content and separate current outstanding; void and reissue without losing history.

### 5. Independent contractual periods and actual work (physical/contract review)

Evidence: ccp_coaching_validate_period requires full calendar month contained within one version, or exact contract bounds; a contract starting on the 15th, changing rates mid-month or ending early cannot be posted as a normal monthly period. Occurrence threshold evaluator resets at each immutable version and counts only prior completed qualifying attendance in that version. Agreement components have bounded roles/rates but limited cadence and no independent period adjustment policy.

Decide explicit partial-period policy (full approved amount, explicit prorating rule, or teacher-reviewed fixed amount; never infer), service period vs effective rate interval vs payment date, threshold period and rollover behavior across rate changes. Model stable contractual period/component identity or equivalent nonoverlapping source slices, with reviewed aggregate calculation and exact reconciliation; no duplicate monthly debt and no arbitrary formula engine. Verify that attendance-dependent and independent coach compensation are distinct: coach may perform/earn for a scheduled group with zero attending students, even if no student is charged. Make qualifying instructor service/availability and per-student eligibility explicit, not inferred from the same learner billability flag. Separate contracted, observed and paid time. Ordinary lesson capture remains possible with no agreement or finance evidence.

Acceptance: salary without lessons, contract starts mid-month, changes rate mid-month, group all absent but coach worked, student leaves mid-month, selected extra after threshold spanning terms versions, reversal/reapproval after correcting prior session. Unknown time never silently becomes observed time.

### 6. Money and entitlement scope (target contract review, no speculative ledger)

Evidence: financial_obligations has one billing_account_id and one original participant obligation per occurrence, participant_financial_decisions has one current coverage pointer, credit_redemptions is UNIQUE(decision_id), credit_packages is scoped to one learner/workplace. Existing lots preserve transfer lineage. These deliberately support a single payer/one package plus explicit residual. Verify whether real coaching requires two paying parties for one service (e.g. organization subsidy and parent balance), shared family packages, or multiple packs for one lesson. If supported scope requires it, separate one service assessment from allocation of liability/coverage to multiple explicitly selected same-currency payers/packages. Constrain summed portions to the assessed charge; do not count both service and slices as debt. Preserve exact funding provenance and forbid accidental cross-tenant/workplace use. If not required now, document the boundary, rather than building generalized split billing speculatively.

Validate currency minor-unit convention across schema, amount formatting, checkout, reports, and historical snapshots: fields named amount_cents should not imply every currency has two fractional digits. Use supported currency registry/exponent or explicitly enforce a documented supported set, keep no implicit FX. Record receipt effective time separately from recording time; review correction/refund effective date, exact original receipt/allocation lineage, external identifiers and event grouping. Distinguish assessed/earned, billed, cash received, unallocated, outstanding, prepaid funding and delivered service; never sum a receipt twice or count package cash as new session revenue. Provider adapters may evolve without a second monetary authority. Preserve real payment/webhook safety.

Acceptance: family payment for multiple children/invoices, partial payment, prepaid purchase and redemption, overpayment and reallocation, refund/charge correction, currencies with zero/two/three fractional digits if supported, optional split payer/package only if approved, no fabricated funds or inferred liabilities.

### 7. Temporal/provenance and security invariants (cross-cutting)

Explicitly define original schedule civil date, planned time/timezone, actual observed start, service/accounting date, observation/recording time and correction provenance; actual start currently selects financial service day when verified, otherwise planned start. Show the basis; review after midnight, time-zone move and retroactive imported lesson. Unknown status is not a fabricated observation. Preserve effective dates of identities and consent; provider rating snapshot already records source identity/handle revision and publication evidence. Check source revisions are durable enough for audit and restore; typed values and stable IDs, not uncontrolled policy JSON. Review owner-scoped FKs, RLS/ACL, archive and erase paths across retained unrelated domains as well as changed tables. Recovery must not elevate unverified import into trusted observed/paid/consented data. Auth identity, storage and externally published documents have explicit separate recovery/erasure rules. No live data used in this review.

Acceptance: complete field disposition inventory, date and source truth tests, tenant crossing and role tests, exact synthetic restoration including new references, protected archive/history and erasure, no private location/meeting/child/payment secrets in unauthorized views or logs.

## Deliberate boundaries

Do not add Academy multi-tenant organization/staff hierarchy, payroll/accounting/tax engine, exchange-rate conversion, generalized rule language, platform-specific external integrations, granular per-minute attendance telemetry, or a venue catalog solely to avoid hypothetical future migrations. Single teacher tenant remains the current supported scope. Extend through bounded typed records and reviewed future migrations when actual scope changes. No guarantee that a living product will never need a migration. Avoid hardcoding commercial quotas, provider secrets, or presentation details into coaching-domain truth.

## Continuation gate

1. Resolve the mandatory structural findings and explicitly settle the bounded open scope questions. Record exact types, source mapping, constraints, temporal semantics, writer/reader inventory and acceptance cases in the existing coordinated design. Distinguish proven existing behavior from new proposal.
2. Assemble one complete inactive successor, compare independent fresh catalogs and all field/relationship dispositions; test core SQL/ACL/concurrency/restore before dependent changes. Preserve prior source lock and acceptance ancestry.
3. Port production website/MCP and tests against this reviewed target. Retain existing business behavior unless explicitly changed. No compatibility adapters, no skipping failing tests, no broad replacement merely for naming consistency.
4. Require all existing and new regression, strict parity, generated contract, backup/restore, security and deployment gates; follow separate exact ADR-0020 permit and operator cutover. No source acceptance until evidence. No deployment from this review.
