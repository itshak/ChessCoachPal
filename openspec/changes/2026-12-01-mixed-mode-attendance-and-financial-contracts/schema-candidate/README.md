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
