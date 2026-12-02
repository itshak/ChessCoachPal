# Change: consolidate coaching locations, mixed attendance and financial contracts

**Status (2026-12-02):** Revised proposal after direct review of main at `c1f29e7ad6a760e74853635652d853a2c2a7fd60`. No DDL, implementation, schema permit, live reset or deployment in this PR. See [source review](source-review.md).

**Priority:** One coordinated P0 schema successor, before implementing any dependent persisted workflow. Preserve the existing source lock until the exact successor is separately reviewed under ADR-0019/0020. No competing schema owners.

## Why

The current model already has canonical teaching occurrences, frozen attendance rosters, effective-dated compensation, invoice/payment workflows and prepaid credits. However, the full baseline confirms that `teaching_sessions` has **no general location field**, only `is_home_visit`; event location is a different domain. Participant attendance has no delivery channel or attended duration. Credits currently mean one fixed-length lesson each, selected during invoice generation, and an issued sent invoice can be treated as usable even without cash funding. Native obligations/receipts and invoice items/payments have separate write paths; native exact sponsorship already fences automatic invoice/credit handling, but that is not one financial authority.

Adding a few fields without resolving these conflicts would freeze the wrong model again. This change consolidates the agreed workflows and removes superseded pre-v1 contracts rather than extending both architectures.

## Outcome

- Optional defaults at workplace, group, student and private/group schedule level; one typed delivery/location model with independent actual session and participant evidence.
- One scheduled/actual occurrence, one instructor duration, frozen roster and individually recorded status/channel/minutes. Mixed physical, video and telephone participation remains one session.
- Effective-dated coach compensation at workplace, group, private student/series and exact occurrence: hourly, per-session/group, per eligible student, fixed monthly, explicit hybrid base plus extra, explicit revenue-share terms and unpaid/volunteer. Missing terms are unknown, not zero.
- Independently resolved student payment arrangements (per lesson, prepaid, monthly, course/term, waived/custom fixed terms), separate payer identity, method and actual receipt. One receipt is counted once even when it settles both a teaching receivable and a displayed student bill.
- Flexible prepaid entitlement units, explicit coverage and selection, immutable redemption/return/refund/transfer history, balance derived from ledger and funding, with no duplicate charge.
- One canonical financial authority: native obligations, receipts, allocations and reversals, extended where necessary. Invoice documents and credits reference that authority. Retire separate invoice payment authority, mutable legacy rate fallbacks and duplicate charging writers; do not remove useful invoicing workflows or paid/private visibility rules.
- MCP-first shared domain logic, browser parity and safe confirmed corrections. No mandatory finance or location setup before ordinary lesson capture.

## Scope and dependencies

The [source review](source-review.md) distinguishes verified existing contracts, missing persisted state and behavior gaps. [Design](design.md) describes the proposed target field/relationship contracts, invariants and intentional breaking changes. [Schema review](schema-review.md) governs exact authorization; [tasks](tasks.md) and [acceptance matrix](acceptance-matrix.md) govern completion.

Coordinate with existing workplace compensation/billing, contacts/payers, temporal enrollment, professional recurrence, daily lesson close, portal privacy, reports, canonical backup/import, material evidence and UI redesign proposals. Those remain owners of their independent functionality/acceptance; they MUST NOT introduce competing DDL. Preserve ratings, commercial entitlements, active-student quota, one Personal workplace, materials, portal authorization, unrelated tested features and notices.

## Binding execution order

1. Complete the field-level inventory and resolve outstanding policy/design decisions for all persisted requirements, including active proposals and in-flight successors. Approve the single target; no physical schema work before the authorized design.
2. Assemble **all** schema changes at once in the one fresh-install baseline, including constraints, guards/RPC contracts, manifest, generated types, synthetic fixtures and restore/erasure contract. Remove obsolete physical contracts in that same target. No interim feature migration or compatibility layer.
3. **Only after the complete candidate schema exists**, run its isolated fresh-schema, catalog, SQL/RLS/ACL/concurrency, type-contract and restore tests. Record failures honestly. Existing app tests that cannot run against breaking new contracts are not a reason to add adapters or revert to a partial schema; reconcile them in the next phase. Ordinary documentation PR CI is not candidate acceptance.
4. Implement all feature services, UI, MCP, reporting, exports and tests against that fixed candidate. Then run the entire relevant test suite and exact-head required workflows.
5. Obtain independent exact-source review and the separately landed ADR-0020 digest permit; activate the successor lock with the complete verified implementation and preserve predecessor ancestry. Keep the guard intact. No further planned schema churn; genuinely unexpected future DDL requires a new explicitly reviewed successor.
6. For actual pre-GA cutover, prefer a **clean empty rebuild** rather than legacy data migration. Discard development data explicitly; retain/reimport only records specifically authorized by the operator (if any). This proposal is not target-specific permission to delete real beta data. ADR-0017 off-host verified backup, restore and explicit target/retain-discard approval still apply.

## Non-goals

No tax-compliant invoices/receipts, payroll withholding, bank reconciliation, automatic charging/refunding, arbitrary formula engine, generic CRM, Academy tenant, new commercial plan rules, or provider activation. Existing invoice communication and authorized checkout behavior must be preserved or explicitly retired by a separate reviewed decision; this proposal does not activate money movement. No legacy data compatibility, aliases, dual writers, old migration chain or version negotiation. No private strategy, real data, credentials or operational exports in public source.

## Acceptance

New capability requirements and affected canonical attendance/invoice safety deltas, plus the acceptance matrix, are binding target behavior; all tasks stay unchecked until actual evidence. A planning PR is neither a schema permit nor a release.
