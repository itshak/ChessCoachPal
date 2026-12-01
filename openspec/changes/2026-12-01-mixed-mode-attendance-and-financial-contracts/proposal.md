# Change: mixed-mode lesson attendance and complete coaching financial contracts

**Status:** Proposed post-freeze schema amendment. This is a design and approval request, not an accepted schema permit, implementation, deployment, or live database reset.

**Priority:** P0 — schema decision before any dependent implementation.

**Schema authority:** ADR-0019 remains in force. This change requests one explicitly reviewed post-freeze amendment. No feature branch may independently add DDL, update the schema lock, or apply an incremental migration.

## Why

A single group lesson can include students in the room, on a video call, and by telephone at the same time. The current canonical lesson model correctly has one `teaching_sessions` occurrence and per-student `session_attendance`, but attendance currently records status and note rather than each participant's actual delivery channel. A single session-level location string cannot fully describe mixed participation.

The wider coaching model also needs clear, consistent semantics across workplaces, groups, students, individual sessions, coach earnings, student charges, payment receipts and prepaid credits. The repository already has substantial canonical finance and credit work; this change must reconcile and reuse it rather than create parallel ledgers.

## Outcome

- One lesson occurrence remains one teaching event and one instructor-duration record.
- Each participant independently records attendance status, delivery channel and actual attended duration where needed.
- The session's default delivery/location context is distinct from each participant's actual channel.
- Workplace, group and student defaults resolve predictably into a lesson snapshot; later default edits do not rewrite historical lessons.
- Coach compensation and student payment obligations remain distinct, effective-dated and auditable.
- Credit package purchases, redemptions, adjustments and refunds remain an auditable ledger; a credit-funded lesson is not also charged as an unpaid cash obligation.
- Website and MCP use the same shared domain services, schemas, authorization and parity tests.

## Existing canonical contracts to preserve and verify

The current source already contains:
- `compensation_agreements` with `coach_earning` and `participant_charge` roles and `hourly`, `per_session`, `per_student` and `fixed_period` models;
- workplace, group, student and exact-session agreement scopes;
- financial obligations, received payments, allocations and reversals;
- `credit_packages`, `credit_redemptions` and `credit_adjustment_events`;
- canonical `teaching_sessions`, frozen `session_participants` and per-participant `session_attendance`.

These remain the authoritative sources. Do not duplicate them. The change must explicitly verify effective-dated workplace defaults and group/student overrides, monthly fixed compensation semantics, actual payment method versus payment arrangement, configurable credit deduction, group-session redemption per participant, refund/reversal accounting, and the existing no-double-charge invariant.

## Scope

1. Add a typed session-level default delivery mode and per-participant actual delivery mode, with explicit values for in-person, video, telephone and other supported channels. Absence/excused absence has no delivery mode. The session's venue/location is not inferred from the participant channel.
2. Record participant-level actual attended minutes or start/end evidence for late arrival/early departure without multiplying instructor duration by participant count.
3. Define the canonical location/default hierarchy and snapshot rules for workplace, group, student and individual lesson. Preserve the actual location and delivery context on the lesson occurrence; defaults are suggestions, not historical truth.
4. Reconcile compensation and student payment semantics against the existing schema. Coach earnings, participant charges, money received, credit balance and credit redemption are separate facts. Monthly fixed salary is period-level, not fabricated as a per-lesson earning. Group compensation is not multiplied by student count unless the agreement explicitly says per-student.
5. Reconcile prepaid packages and credit deductions. A package may be scoped to private lessons, group sessions or duration-based units; a group lesson may consume one credit per attending participant. Every redemption/adjustment/refund is immutable and idempotent. A credit-funded lesson cannot also create a duplicate unpaid participant charge.
6. Preserve teacher ownership, tenant isolation, least privilege, audit/replay safety, multi-currency and website/MCP parity.

## Non-goals

- No accounting/tax compliance, payroll withholding, bank reconciliation, tax-provider integration or automatic payment collection.
- No organization/academy tenant model.
- No generic custom-field or arbitrary compensation formula engine.
- No duplicate finance, credit or attendance source of truth.
- No per-feature production migrations, compatibility views, legacy aliases or dual writes.
- No production deployment or live database reset in this change.

## Required delivery order

1. Inventory current SQL, manifest, generated types, active OpenSpec changes, API/MCP callers, tests, backup/restore and existing compensation/credit behavior.
2. Obtain the post-freeze schema decision and approve one complete field-level schema amendment. Resolve every persisted requirement from this proposal before editing the canonical SQL.
3. Build the complete candidate canonical baseline, transition manifest, generated types and synthetic fixtures together on one candidate branch. Do not split DDL across feature branches.
4. Only after the entire candidate schema is assembled, run the complete schema, RLS, authorization, type, unit, integration, browser/MCP parity, security, fresh-install and restore test suites. No test run against an intentionally partial schema is acceptance evidence.
5. Implement all shared domain services, API/MCP operations and website UX against that one accepted schema. Run the full relevant suites again after implementation.
6. Independently review the exact candidate and create the successor schema lock only after all schema and functionality acceptance gates pass.
7. A real deployment reset/rebuild is a separate ADR-0017 operation requiring exact target approval, verified off-host backup and tested restore. This proposal does not authorize deletion of any live or beta data.

## Acceptance summary

See [design.md](design.md), [specification](specs/lesson-delivery-finance/spec.md), [tasks.md](tasks.md) and [schema review](schema-review.md). No task may be marked complete without exact-commit evidence. Source acceptance, schema freeze, deployed schema, and live client acceptance remain separate gates.
