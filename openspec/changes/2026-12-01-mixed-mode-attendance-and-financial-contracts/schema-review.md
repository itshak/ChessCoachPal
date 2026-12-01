# Proposed post-freeze schema change-control review

**Status: PROPOSED — not a permit.** ADR-0019 and the repository's schema-freeze guard remain controlling. This document does not authorize candidate DDL, a successor checksum lock, deployment, or any database operation.

## Source facts confirmed during proposal preparation

- The repository already has a canonical frozen fresh-install baseline and a checked-in SHA-256 lock.
- Existing canonical teaching truth is `teaching_sessions` + frozen `session_participants` + `session_attendance`; one group occurrence remains one instructor event.
- Existing compensation source includes effective-dated `compensation_agreements`, roles `coach_earning` / `participant_charge`, models `hourly`, `per_session`, `per_student`, `fixed_period`, and workplace/group/student/exact-session scope.
- Existing financial source includes obligations, received payments, allocations and reversals.
- Existing credit source includes `credit_packages`, `credit_redemptions` and `credit_adjustment_events`.
- Existing session records already have a `location` field; its actual semantics and any default hierarchy must be verified against the exact SQL, types and service callers before proposing a replacement.

## Candidate schema decision requested

Authorize one coordinated post-freeze amendment only if the inventory proves missing durable state for:
1. Session default delivery mode and per-participant actual delivery mode/provider/attended duration.
2. Effective location defaults and immutable lesson/participant location snapshots, if existing fields cannot represent the agreed hierarchy without ambiguity.
3. Hybrid coach compensation as normalized agreement components, if it cannot be safely represented by current agreement models.
4. Explicit student payment-arrangement type and package deduction units/rules, only where current typed fields and ledgers do not already represent them.

The exact physical diff must include, for every new field/relation: owner, tenant key, composite FK, nullability, allowed values, temporal rules, uniqueness, indexes, RLS, grants, RPC access, generated types, audit/replay, account-erasure and backup/restore semantics. No generic JSON formula engine.

## Non-negotiable constraints

- One canonical baseline and manifest; no per-feature DDL or compatibility layer.
- No duplicate lesson, attendance, compensation, payment, package or credit ledgers.
- Do not weaken tenant isolation, least-privilege grants, immutable receipts or financial reversal rules.
- All schema changes are applied together before schema-dependent test execution or feature implementation.
- After complete schema and functionality acceptance, issue one reviewed successor schema lock.
- No automatic production/beta reset. A clean rebuild/reimport is permitted only through separate target-specific ADR-0017 approval and verified off-host recovery.

## Approval and execution sequence

1. Schema authority reviews the gap matrix and approves the exact candidate design.
2. Candidate branch changes the canonical SQL, manifest, generated types and synthetic fixtures together.
3. Only after the candidate schema is complete, run full schema/security/tenant/restore/type tests.
4. Implement shared services, website and MCP parity.
5. Run full application and exact-head workflows; independently review results.
6. Create the successor lock from the accepted exact source.
7. Separately authorize any live cutover/reset after off-host restore and explicit data-retention decisions.

This proposal intentionally leaves the current schema lock untouched. It must not be treated as a schema activation permit.
