# ADR-0040: Review exact coaching schema successor baseline

**Status: Accepted and integrated in source (2026-12-07).** Date: 2026-12-06. This record documents the independent technical review and acceptance evidence for the exact coaching schema successor (`openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts`) under [ADR-0020](0020-review-exact-preproduction-schema-successors.md). This separate approval-only PR does **not** alter the active canonical baseline SQL, transition manifest, active schema freeze lock, or freeze guard script. Landing this PR requires independent owner inspection and merge; no deployment, production database access, live cutover, or external billing activation is authorized.

## Requirement and decision

The mixed-mode attendance, recurrence lineage, effective-dated financial contracts, native financial ledger, prepaid credit provenance, immutable invoice document/delivery lifecycle, material content revisioning, and account recovery contracts require replacing overlapping legacy rate/payment columns and obsolete billing/slot RPCs with a single canonical pre-v1 baseline (per [ADR-0001](0001-pre1-breaking-changes.md) and [ADR-0017](0017-pre-v1-single-final-cutover-no-compatibility.md)).

The reviewed successor establishes:

- **132 physical public tables** (all with PostgreSQL RLS enabled), **1,461 physical columns**, **23 public enums**, **1 composite type** (`public.coaching_location`), and **461 distinct required object names** in `scripts/schema-transition-manifest.json`, with **zero** obsolete `payments` table or legacy rate/payment columns (`default_rate_cents`, `travel_fee_cents`, `duration_rate_cents`, `rate_basis`, `is_home_visit`, `slot_rate_cents`, `rate_cents`, `bill_attended`, etc.).
- **Single canonical owner-command write boundary** shared by website API routes (`138/138` teacher-business route families) and delegated OAuth MCP (`346` registered tools; `62/62` canonical workflow cases; `46/46` gateway actions; `93/93` behavioral parity checks).
- **Strict least-privilege ACL posture** verified in disposable Supabase PostgreSQL 17.6 (`2,692` total catalog grants): **0** `anon` table grants across all 132 public tables, **0** `authenticated` `TRUNCATE`/`MAINTAIN`/`REFERENCES`/`TRIGGER` grants, **0** direct `authenticated` grants on `agent_oauth_clients`, `agent_oauth_codes`, `agent_oauth_grants`, `agent_tool_receipts`, **0** direct `authenticated` DML on `session_notes`, and **0** direct `authenticated` `INSERT`/`DELETE` on `teachers`.

Decision: **Accept the exact reviewed successor bytes below for the narrow preproduction source transition**, subject to independent owner approval and merge of this approval-only PR, followed by merging protected `main` into activation PR [#292](https://github.com/itshak/ChessCoachPal/pull/292), activating the exact lock bytes below, and passing all required protected CI checks before landing.

## Exact identity and checksums

- Construction PR [#290](https://github.com/itshak/ChessCoachPal/pull/290) hardened head: [`23a7959831e0272f8497631693558feb74752ae1`](https://github.com/itshak/ChessCoachPal/commit/23a7959831e0272f8497631693558feb74752ae1) (handoff reviewed from `d8016a0f42202fbfbd4fea3b0f2636309f846359`).
  - Inactive candidate draft `assembled-draft.sql` SHA-256: `0db8359746f6faffe99ecbc7ed0f9a57d7c5f16f241743b1e147b16e012ad0a1` (independently regenerated via `assemble_successor.py --draft` with `pglast==7.25`, byte-identical).
  - Proposed transition manifest `transition-manifest.proposed.json` SHA-256: `1109800630ac8a7c3c07f1021c4689d8b8cb2e2a155b4b14da8d68ad3efe94d0`.
  - Generated successor TypeScript contract `lib/supabase/successor-database.generated.ts` SHA-256: `8c1a99e949a5815693f21d2e4066e272c30bdda1298705663ab3016cf944ccfa` (exact byte match to `supabase gen types typescript --local --schema public`).
- Activation candidate PR [#292](https://github.com/itshak/ChessCoachPal/pull/292) accepted source commit (`S`): [`2e7c2a6d3a395f4e2f3e3ab6c2555e88968ec2b2`](https://github.com/itshak/ChessCoachPal/commit/2e7c2a6d3a395f4e2f3e3ab6c2555e88968ec2b2), tree `57d5dba2bc3a3e2b067ad736fa8349b9f5b0e38e`.
  - Protected base (`main`): `5eb030b293b44d68f3787c4e6457c68b8be33cf4`.
  - Prior accepted source retained in ancestry: `ccda73f632ae85b9237ba2d7907f3bae38c32baa` ([ADR-0038](0038-material-library-source-review.md)).
  - Activated canonical baseline SQL (`supabase/migrations/20261107000000_chesscoachpal_baseline.sql` — identical to hardened `assembled-draft.sql` except replacing the 2-line inactive-draft banner with the canonical baseline header):
    - SHA-256: `9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957`
    - Git blob: `432678e3172c4782f8d5be351e755ea9047d2955`
  - Activated transition manifest (`scripts/schema-transition-manifest.json`, with `baselineSha256` pinned to `9347ef43...`):
    - SHA-256: `004055eb1fe0c845250a84a03b3936a7f88a1c39abbc3ab3538264d42efc2486`
    - Git blob: `2b6a1cb3000234d9288f1039b1f6107b162946d9`
  - Active lock (`scripts/schema-freeze-lock.json` Git blob `61050c6f3bae8ef25db0de130aa2eee8c33d8acf`, SHA-256 `507a28d48af1be4d553b2e154047b483bbcc8655d283799c8fd2ccfc9f7bc21c`) and freeze guard (`scripts/schema-freeze-lock.mjs` Git blob `f78746af90364792f1b08bac8787b3b54bea08ba`) remain unchanged from protected `main` in both PR #292 (`2e7c2a6`) and this approval PR.

## Independent critical review findings and fixes applied before approval

1. **Critical — Supabase default-privilege ACL exposure (fixed in `23a7959`):** Independent inspection of the materialized Supabase `catalog.json` from handoff `d8016a0` revealed 317 `anon` table grants across 43 public tables and 202 `authenticated` `TRUNCATE`/`MAINTAIN`/`REFERENCES`/`TRIGGER` grants across 52 public tables (including all 8 privileges on `agent_oauth_clients`, `agent_oauth_codes`, `agent_oauth_grants`, `agent_tool_receipts`, direct DML on `session_notes`, and `INSERT`/`DELETE` on `teachers`). Because PostgreSQL RLS does not govern `TRUNCATE` or `MAINTAIN`, this violated least-privilege tenant isolation. Fixed in `schema-candidate/invoice-delivery.sql`, regenerated all candidate artifacts, added schema-wide ACL assertions to `synthetic-acceptance.sql`, `scripts/schema-effective-roles-synthetic.sql`, and `e2e/schema-freeze-historical-role-proof.spec.ts`, and verified `total_grants=2692` with zero leaks in disposable hosted Supabase (`47686541633`).
2. **High — Nondeterministic ordering in `financeLedgerList` and `teacherPortalGrantsList` (fixed in `23a7959`):** All 12 queries in `lib/server/finance-ledger-service.ts` lacked deterministic tiebreakers (e.g., `compensation_agreement_components` ordered only by `ordinal`), causing nondeterministic array order between website API and MCP tool responses and breaking hosted `smoke` CI at `d8016a0` (`e2e/parity-compensation-earnings-summary.spec.ts:111`). Added explicit tiebreakers to all 12 ledger queries and `lib/server/portal-grants-service.ts`, added unit regression coverage (`lib/server/finance-ledger-service.test.ts`), and verified hosted `smoke` CI (`47686541654/job/146201218131`) passed 100%.
3. **High — Full-repository ESLint failures (fixed in `23a7959`):** Resolved all 5 ESLint errors across `app/(teacher)/coaching/lessons/[id]/page.tsx`, `components/teacher/MaterialLibraryNavigation.tsx`, and `experiments/design-lab/src/comparison.jsx` (`npm run lint` now passes with 0 errors).
4. **High — Baseline-dependent verification & seed reconciliation (fixed in `2e7c2a6` on PR #292):** Reconciled `supabase/seed.sql`, `scripts/final-schema-source-inventory.mjs`, `scripts/final-schema-source-inventory.test.mjs`, `scripts/unified-schema-freeze.test.mjs`, `scripts/canonical-cutover-audit.test.mjs`, `scripts/final-saas-schema-foundation.test.mjs`, `scripts/check-db-row-contracts.mjs`, `scripts/schema-final-baseline-synthetic.sql`, `scripts/schema-effective-roles-synthetic.sql`, `scripts/material-evidence-restore-synthetic.sql`, `scripts/verify-schema-transition-convergence.sh`, `scripts/verify-m5-restore.sh`, `scripts/check-runtime-test-schema.sh`, and runtime CI workflows so the activated canonical baseline passes every source, SQL, row-contract, M5 restore, and E2E check natively.
5. **Medium — Untested `revenue_share` period calculation path (fixed in `23a7959`):** Added end-to-end SQL acceptance coverage in `synthetic-acceptance.sql` verifying `ccp_coaching_record_revenue_evidence` and `ccp_coaching_calculate_period` for both `allocated_native_receipts` and `verified_external_total`, exact replay, and duplicate-period rejection.

## Disposition of the 21 absent predecessor required objects

Every predecessor required object absent from the successor manifest was independently audited against `assembled-draft.sql` and production callers (`0` remaining callers in `app/`, `lib/`, `components/`):

| Absent predecessor object | Replacement in activated successor |
| --- | --- |
| `ccp_assert_no_automatic_sponsor_source` | `ccp_coaching_resolve_participant_payer`, `ccp_coaching_effective_occurrence_agreement`, `ccp_coaching_capture_initial_terms` |
| `ccp_compensation_exact_session_guard` | `ccp_coaching_agreement_scope_guard`, `ccp_coaching_validate_agreement_version`, `ccp_coaching_effective_occurrence_agreement` |
| `ccp_compensation_exact_sponsor_commit` | `ccp_coaching_save_agreement_version` |
| `ccp_credit_adjustment_commit` | `ccp_coaching_adjust_package`, `ccp_coaching_transfer_package_units`, `ccp_coaching_record_package_refund` |
| `ccp_credit_adjustment_preview` | `ccp_coaching_credit_preview`, `ccp_coaching_list_packages` |
| `ccp_exact_sponsor_write_boundary` | `ccp_coaching_agreement_scope_guard`, `ccp_coaching_save_agreement_version` |
| `ccp_finance_allocate_payment` | `ccp_coaching_allocate_receipt` |
| `ccp_finance_earning_summary` | `ccp_coaching_obligation_read` |
| `ccp_finance_period_end_actuals` | `ccp_coaching_obligation_read`, `ccp_coaching_review_periods` |
| `ccp_finance_post_obligation` | `ccp_coaching_post_occurrence`, `ccp_coaching_post_period` |
| `ccp_finance_post_private_series_obligation` | `ccp_coaching_post_occurrence`, `ccp_coaching_save_agreement_version` |
| `ccp_finance_record_payment` | `ccp_coaching_record_receipt`, `ccp_coaching_record_invoice_payment` |
| `ccp_finance_reverse` | `ccp_coaching_reverse_finance`, `ccp_coaching_reverse_participant_settlement`, `ccp_coaching_reverse_period_liabilities` |
| `ccp_guard_private_series_provenance` | `ccp_coaching_agreement_scope_guard`, `ccp_coaching_save_agreement_version` |
| `ccp_private_series_compensation_commit` | `ccp_coaching_save_agreement_version` |
| `ccp_session_amendment_capture` | `ccp_coaching_audit_session` (retains `session_amendment_events` audit writes) |
| `ccp_sponsor_participant_review_guard` | `ccp_coaching_capture_initial_terms`, `ccp_coaching_commit_terms_review` |
| `ccp_teacher_ad_hoc_session_create_internal` | `ccp_coaching_create_session` |
| `ccp_teacher_archived_lesson_recovery_commit` | `ccp_coaching_archived_student_recovery` |
| `ccp_teacher_completed_archived_recovery_commit` | `ccp_coaching_archived_student_recovery` |
| `ccp_teacher_daily_session_complete_with_material` | `ccp_coaching_daily_complete_with_material` |

## Resolution of the four `assembly-review.json` blockers

All four items emitted by `assemble_successor.py` are static governance placeholders (zero dynamic structural blockers):

1. **Draft not yet installed in disposable Supabase:** Resolved by hosted disposable Supabase PG 17.6 runs `47686536297` & `47686541633` (`targeted` + `regression`), independent restore (`catalog.json == independent-restore-catalog.json`, `SUCCESSOR_INDEPENDENT_RESTORE_AND_STORAGE_OK`), and local PG 17 verification.
2. **Generated TypeScript contract not yet verified against materialized catalog:** Resolved by exact `cmp lib/supabase/successor-database.generated.ts generated-database.ts`, `check-successor-generated-contract.mjs`, and `check-db-row-contracts.mjs` (`132` tables, `1,461` columns, `0` issues).
3. **Website/MCP consumer migration and end-to-end parity not yet verified:** Resolved by `138/138` teacher-business route families, `346` MCP tools, `mcp:parity:strict`, `495/495` full browser/MCP regression (`47686536297`, `47686541633`, `47686541654`), and independent signed Web+MCP proxy acceptance (`47686541605`).
4. **ADR-0020 protected-base successor approval not yet landed:** Addressed by this separate approval-only PR (remains open until independent owner merge).

## Completed exact-candidate hosted verification (`23a7959`)

All 20 hosted CI checks on PR #290 (`23a7959831e0272f8497631693558feb74752ae1`) passed:

- [CI `test` / `docker` / `compose` (`47686541668`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541668): passed.
- [Coaching schema successor `source-regression`, `fresh-schema (targeted)`, `fresh-schema (regression)` (`47686536297`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686536297) and [PR run (`47686541633`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541633): passed (exact catalog `2,692` grants, 0 ACL leaks, independent backup/restore, 495/495 Playwright regression tests).
- [E2E `smoke` (`47686541654/job/146201218131`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541654/job/146201218131): passed (29m41s).
- [Independent Web and MCP acceptance `signed` (`47686541605`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541605): passed (7m49s).
- [M5 backup-restore `restore` (`47686541669`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541669): passed (4m40s).
- [Self-host Compose `fresh-compose` (`47686541618`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541618): passed (4m36s).
- [Adaptive Home & Calendar review (`47686541607`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541607): passed.
- [Schema compare (`47686541678`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541678) & [Security reachable-history (`47686541658`)](https://github.com/itshak/ChessCoachPal/actions/runs/47686541658): passed.

## Review limitations

- Real third-party ChatGPT and Claude Desktop client-side acceptance (including live client ToolSearch behavior) is outside this synthetic CI pass and must be documented separately.
- Assistive-technology / screen-reader manual accessibility testing was not performed in this automated review.
- GitHub repository branch protection on `main` is not currently configured via GitHub Rulesets/Branch Protection; therefore ADR-0020's independent-approval separation relies on explicit owner inspection and merge of this PR before lock activation on PR #292.
- No production deployment, live database cutover, or external payment/email provider activation is tested or authorized.

## Exact permit

Previous complete lock SHA-256:
`507a28d48af1be4d553b2e154047b483bbcc8655d283799c8fd2ccfc9f7bc21c`

Successor complete lock SHA-256:
`069a51a4576c6c9bcdca7c8735b8cc70b4fa556806e665887bacf124ec6f4edd`

Successor lock bytes (two-space JSON indentation, final LF):
```json
{
  "version": 1,
  "acceptedSourceCommit": "2e7c2a6d3a395f4e2f3e3ab6c2555e88968ec2b2",
  "sha256": {
    "supabase/migrations/20261107000000_chesscoachpal_baseline.sql": "9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957",
    "scripts/schema-transition-manifest.json": "004055eb1fe0c845250a84a03b3936a7f88a1c39abbc3ab3538264d42efc2486"
  }
}
```

The separate version-1 permit (`scripts/approved-schema-freeze-successor.json`) names `ADR-0040` and these two complete lock digests only. This PR does not activate the lock.

## Remaining procedure

- [x] Independent critical review, ACL hardening, ordering/lint/revenue-share fixes, and full hosted CI green on PR #290 (`23a7959`).
- [x] Activation candidate PR [#292](https://github.com/itshak/ChessCoachPal/pull/292) prepared at `2e7c2a6` with unchanged lock and guard.
- [x] Independent owner inspection and merge of this ADR-0040 approval-only PR after its checks pass (#293, `7a3b080`).
- [x] Merge updated `main` into PR #292 (preserving `ccda73f`, `2e7c2a6`, and the approval commit in ancestry — no squash/rebase), write the exact approved `scripts/schema-freeze-lock.json` bytes (`069a51a4...`), confirm all required protected CI checks pass green, and merge PR #292.
- [ ] Archive OpenSpec change `2026-12-01-mixed-mode-attendance-and-financial-contracts` only after PR #292 is merged and verified on `main`.
- [ ] Separate real-client acceptance and expressly authorized live cutover gates remain outside this decision.

## Source integration outcome

The owner approved ADR-0040, #293 landed before the lock changed, and the exact lock was activated on #292. All nine hosted workflows passed on `d72f187`; main merged the identical tested tree as `b082d6a`. See [source acceptance](../../openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/SOURCE_ACCEPTANCE.md). Earlier prospective descriptions in this ADR preserve the original review context; operational acceptance and OpenSpec reconciliation are not asserted complete.
