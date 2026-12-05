# Acceptance matrix (planned, synthetic evidence only)

Each row needs direct SQL/RPC invariants where relevant, shared-service tests and authenticated website/delegated MCP parity where user-visible. Add exact tests to current registry; no old scenario count substitutes for coverage.

| Case | Required result |
| --- | --- |
| One 90-minute group, 2 physical + video + phone + absent | One occurrence and 90 instructor minutes; 5 roster rows, independent statuses/modes/minutes; no duplicated notes/earnings. |
| Present unknown channel / historical unknown actual time | Capture succeeds honestly; no assumed channel or elapsed-time accrual. |
| Invalid absent/cancelled channel, negative/excess duration | Atomic rejection; unchanged receipt/audit/financial records. |
| Workplace / group / student / series / explicit override and explicit clear | Correct deterministic resolution; preserve historical snapshots, unrelated contexts and contact privacy. |
| Weekly group and private series; skip/reschedule/DST and later membership changes | One occurrence per original date, frozen roster, no duplicate materialization or retrospective edits. |
| Hourly 90 min at 120 ILS/h for eight learners | One 180 ILS coach earning; no automatic participant debt or payment. |
| Workplace vs group vs private series/student vs exact sponsor | Deterministic eligible role/scope and date; reject equal-priority conflicts; preserve prior posted terms. |
| Fixed monthly salary with zero lessons, base plus selected extras, explicit revenue-share basis, volunteer | Exactly one salary per period, only eligible extras, percentage derived from verified basis, no fabricated cash; unpaid distinct from unknown. |
| Student monthly/term/course, waived, per-lesson | One charge per approved source/period; included sessions no new debt; waived not missing rate. |
| Private charge also teacher earning | One receivable and one receipt, no double report total. |
| Collective school compensation and independent family payment | Distinct obligations only if separately agreed; no cross-payer inference or receipt duplication. |
| Invoice generation/native posting/credit redemption race | Exactly one canonical charge or coverage and approved residual; no duplicate receipt, invoice line or balance. |
| Cash/bank/card/wallet and mixed currencies; repeated external receipt | Same receipt ID across clients, exact payer/currency, allocation cap; separate currency totals. |
| Draft partial/full payment, send/checkout race, correction/void | Paid-floor, no disclosure until explicit send/grant, correct outstanding, immutable reversals and provider reconciliation, no real external calls. |
| 10 × 90-min package, 3 used | 7 units remain; purchase receipt separate from earned amount; no row-count assumption for variable units. |
| Group-seat, duration blocks and monetary credit, insufficient/overlapping packages | Exact typed unit and selected package, deterministic explicit policy; no negative balance, exact monetary residual if approved. |
| Sent unpaid / partial / funded / explicit free package | Funding distinct from invoice workflow; no spend of unfunded units; no fabricated receipt. |
| Cancellation, late cancellation, make-up and fee policy changes | Explicit snapshotted eligibility/deduction; teacher cancellation default no spend; no historical recalculation. |
| Return/replay and refund/transfer | Original event preserved, exact quantity reversal once; same-package funded provenance and capped refund, compatible paired transfer, no double refund evidence. |
| Archived student with unused credits | Retained on hold, no first redemption; exact earlier receipt replay works; reviewed reactivation does not spend. |
| Attendance/duration/location correction after settlement | Channel-only correction audited without changing money; financial change blocked until reviewed reversal/reapproval; stale write has no partial effects. |
| Owner A/B and foreign FK/RPC, anon/read-only/write OAuth, direct DML, CSRF | Reject all unauthorized access, protected private meeting/address/payment details; no tenant leakage. |
| Backup/export/import, erasure, restore | Exact final-format synthetic round trip including all new snapshots/receipts/units, no false funding/consent, fresh target only, independently verified catalog and object restoration. |
| EN/HE/RU, responsive forms and MCP workflow | Same root schema, forwarding, readback, bounded errors and idempotency; keyboard and RTL; unknown values clear. |
| Exact final schema freeze | One baseline and manifest, type/crosswalk completeness, protected-base permit binds old/new locks, required exact integrated workflows green; source approval distinct from live reset. |

## December 3 accepted architecture continuation

Additional binding cases are in [Implementation handoff](IMPLEMENTATION_HANDOFF.md) A–G and [Pre-freeze architecture review](pre-freeze-architecture-review.md). Test all of them, including real calendar view followed by next-week recurrence editing, group membership intervals and rejoin, exact material version, original issued document versus current balance, partial month and rate-version boundaries, zero-attendance verified instructor work, explicit subsidy split and reconciled package portions, currency exponents, effective dates and provenance. Previous regression scenarios remain in scope.
