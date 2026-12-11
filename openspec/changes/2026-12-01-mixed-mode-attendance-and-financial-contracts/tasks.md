# Implementation tasks — source acceptance recorded separately

See [SOURCE_ACCEPTANCE.md](SOURCE_ACCEPTANCE.md) for the exact merged source and completed automated verification. Detailed task/spec reconciliation and live operator gates are distinct.

## 0. Pinned review and approval

- [ ] Refresh main, schema lock/permit and active/in-flight changes; nominate sole schema authority. Reconcile affected active OpenSpecs without competing DDL.
- [ ] Complete keep/replace/drop/add field-level inventory, exact physical schema and API/RPC caller crosswalk against [source-review.md](source-review.md). Inspect actual constraints, source locks, catalog/type gaps and all direct/indirect consumers.
- [ ] Resolve all design review decisions in [design.md](design.md) and [schema-review.md](schema-review.md), including revenue-share basis, hybrid extras, location/default shape, group recurrence, periods, native invoice projection and package funding/units/refund/corrections. Obtain design approval.

- [ ] Apply [implementation handoff](IMPLEMENTATION_HANDOFF.md) sections A–G: dated group membership, read-only future calendar, immutable material content and issued billing document revisions, independent coach work, contractual periods, bounded liability/coverage portions and currency/effective-date/provenance invariants. Record exact physical choices and regressions before continuing dependent feature work.

## 1. All schema changes together — no partial testing or feature implementation

- [ ] Build complete one-baseline target: typed workplace/group/student/context/series defaults, planned and actual session timing/location/delivery, canonical group recurrence, per-participant delivery/duration, audit/receipt and cancellation snapshots.
- [ ] Complete effective versioned agreement components and independent student arrangements, exact precedence/period/source constraints, immutable charge/coverage snapshot and native payment method/provenance.
- [ ] Consolidate invoice documents onto native obligations/receipts/allocations/reversals; package purchase obligation, flexible entitlement units/deduction, exact funding link, append-only redemption return/refund/transfer and cross-path uniqueness/locking. Eliminate redundant physical payment/rate/home-visit authorities and obsolete RPC contracts in the new target; no compatibility views/aliases/dual writes.
- [ ] Finalize tenant FKs, grants/RLS, guarded SQL RPCs, indexes, source-level audit, erasure, typed contracts, transition manifest and synthetic fixtures for ALL changes together.
- [ ] Verify the final target covers all agreed persisted requirements and active dependency needs, with no unresolved planned DDL.

## 2. Candidate schema tests — only when §1 complete

- [ ] Run fresh isolated PostgreSQL/Supabase bootstrap, independently materialized full catalog comparison, typed/SQL-only inventory and transition manifest, SQL invariants and direct authenticated/foreign/anon/service-role permission tests.
- [ ] Verify shared locks and concurrent cross-client source uniqueness, stale/replay, over-allocation/over-refund and credit return, archive and correction invariants; all acceptance matrix SQL cases.
- [ ] Verify fresh backup/export/restore and erasure including new protected records; reject populated restore target; no private/live data.
- [ ] Record exact candidate, commands and evidence; candidate-only checks must not weaken the existing protected lock. Do not claim full application green before replacement consumers exist.

## 3. Functionality against complete schema

- [ ] Refactor every session/recurrence/create/close/correction path, including daily combined teaching evidence, historical import and portal; resolve optional defaults and display actual vs planned with unknown support.
- [ ] Implement shared compensation/arrangement selection, salary/extra/revenue-share, single finance settlement/receipt, invoice/PDF/send/checkout-preservation, and package funding/selection/deduction/reversal flows. No external money action in tests.
- [ ] Replace all legacy payment, invoice-charge and mutable rate fallback consumers; preserve travel/add-on policy only through approved typed terms. Remove dead code/routes/types, never compatibility shims.
- [ ] Update existing web/MCP schemas, API routes, tools/list/dispatcher, consent, read-only scopes, exact input forwarding, and parity registry. Add concise preview/commit workflows and clear errors; do not require multi-step manual setup before ordinary capture.
- [ ] Update Home/Calendar/Students/Lessons/Groups/Workplaces/Finance UX and scoped reports, localization EN/HE/RU, privacy, accessibility, portal, export and restore. All new fields and actions available through website and MCP, same backend.
- [ ] Run all acceptance matrix cases, full current registry and regression suites. Fix real defects, not test expectations to mask broken invariants.

## 4. Exact acceptance and schema lock

- [x] Run strict canonical schema/guard tests, final inventory, pre1:final-cutover:audit, mcp:parity:strict, lint, typecheck, unit/integration, authenticated browser/MCP E2E, required exact-head CI/security/Compose/backup-restore; record run URLs and exact candidate SHA.
- [x] Independent review, exact candidate/manifest/checksum and successor lock. Separate numbered ADR and exact permit on protected base under ADR-0020; prior SQL/lock untouched on approval PR.
- [x] Integrate reviewed base, preserve accepted ancestry, run exact final required workflows; activate new lock and merge only on green required checks. Document source acceptance.
- [ ] Reconcile dependent canonical specs/status and archive the source change, preserving executable evidence references. Do not archive on a draft or unverified run.

## 5. Separate live cutover (not authorized by proposal)

- [ ] Obtain explicit exact-target authorization and discard/retain decision; prefer clean empty rebuild, no migration compatibility.
- [ ] Verify encrypted off-host backup and independent restore, identity/Storage/portal/finance handling and rollback, switch only after tested fresh target.
- [ ] Record actual operation and release acceptance separately. No live data deletion, deployment, provider traffic or external payment authorized by this PR.
