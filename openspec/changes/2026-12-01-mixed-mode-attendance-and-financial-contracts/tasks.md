# Tasks

**Execution gate:** Do not start implementation or run the full test suite until the complete candidate schema (all DDL, manifest, types and fixtures) has been assembled. This task file is not permission to bypass ADR-0019/ADR-0017.

## 0. Inventory and approval — before any schema edit

- [ ] Pin the exact main commit and inspect the complete canonical SQL, schema manifest, generated types and current schema lock.
- [ ] Inventory all active/archived OpenSpec requirements, compensation, billing, packages, credits, lesson/session/attendance code, backups and all website/MCP consumers.
- [ ] Produce a field-level gap matrix: already supported / derivable / missing persisted state / intentionally deferred.
- [ ] Verify actual `session_attendance` status values and all attendance write paths; determine the smallest additive participant delivery contract.
- [ ] Verify existing session `location`, workplace/group/student location defaults and privacy requirements; do not assume the current text field is sufficient.
- [ ] Verify fixed-period salary, group/student agreement precedence, hybrid compensation representation and student payment-arrangement semantics.
- [ ] Verify package credit unit/deduction rules, payment funding, group redemption, cancellation policy, refund/transfer and no-double-charge constraints.
- [ ] Prepare a post-freeze ADR decision with exact object/field diffs, owner/tenant FKs, RLS/grants, indexes, backup/restore and generated-type impact.
- [ ] Obtain explicit schema-authority approval before touching canonical SQL, manifest, generated types or lock.

## 1. Single complete schema candidate

- [ ] Add every approved missing attendance, delivery, location, compensation-component and payment-arrangement field/table/constraint in the one canonical baseline; do not add a per-feature migration.
- [ ] Update the schema transition manifest and all typed contracts in the same candidate.
- [ ] Update backup/export/import, erasure and restore inventories for every new persisted object.
- [ ] Update all synthetic fixtures and schema assertions to the complete candidate.
- [ ] Ensure no duplicate compensation, payment, credit or lesson ledger/table is introduced.
- [ ] Remove unsupported legacy contracts only as part of the same clean target; do not add compatibility aliases, views, dual writes or version negotiation.

## 2. Schema-only verification — only after §1 is complete

- [ ] Run canonical schema guard, manifest, strict inventory and pre-v1 cutover audits.
- [ ] Bootstrap a fresh PostgreSQL database from the complete baseline and compare independent structural snapshots.
- [ ] Run tenant A/B RLS, composite FK, grant/default-ACL, SECURITY DEFINER and direct-RPC bypass tests.
- [ ] Run concurrent and replay tests for attendance correction, compensation agreement resolution, payment allocation and credit redemption/refund.
- [ ] Run synthetic backup/export/import and independent second-instance restore.
- [ ] Run type generation/typecheck, lint, unit tests and all schema-dependent integration tests.
- [ ] Record exact commit, commands, outputs and workflow URLs; no green historical run substitutes for the candidate.

## 3. Functionality — after schema candidate passes

- [ ] Implement shared domain services for session defaults, per-participant delivery channel, actual attendance duration and historical snapshots.
- [ ] Implement deterministic workplace/group/student/exact-session location and compensation resolution.
- [ ] Complete hybrid compensation only through reviewed normalized components; fixed-period salary remains period-level.
- [ ] Complete student payment arrangement and package funding/redemption rules without duplicate money/credit state.
- [ ] Implement website forms, views, correction UX and reports using the shared services.
- [ ] Register equivalent explicit MCP tools/schemas, authorization, idempotency annotations and dispatcher forwarding.
- [ ] Extend parity registry and authenticated browser/delegated-MCP E2E for every new field/action.
- [ ] Add accessibility, localization (EN/HE/RU), timezone/DST, mixed-currency and privacy tests.

## 4. Final verification and schema freeze

- [ ] Run the full project test suite and all exact-head CI, E2E, security, Compose and restore workflows after implementation.
- [ ] Run all strict schema, parity and `npm run pre1:final-cutover:audit` gates.
- [ ] Independently review the final schema, generated types, backup/restore, API/MCP parity and test evidence.
- [ ] Create/update the schema lock only after all acceptance evidence passes; record the exact accepted source commit and SHA-256 values.
- [ ] Update OpenSpec acceptance/status documentation with actual evidence; do not mark unverified tasks complete.

## 5. Separate operational cutover

- [ ] Obtain separate target-specific approval for either the one-time transform or clean rebuild/reimport under ADR-0017.
- [ ] Verify an encrypted off-host backup and successful restore before changing any real database.
- [ ] Record exact retained/discarded data, Auth/Storage/finance/portal reconciliation and rollback/restore procedure.
- [ ] Do not delete or reset the deployed invite-only beta database under this OpenSpec alone.
