# ADR-0042: Admit the exact coordinated workspace persistence successor

**Status:** Owner approved, 2026-12-30; source-lock transition only. No live database access, approval, or migration is granted by this document. The operational cutover is governed separately by ADR-0017 and the operator's target-specific authorization and backup/restore checks.

The approved product scope joins the earlier eight persistence inputs and occurrence roster/combination inputs in one canonical fresh-install baseline: private lesson handover, recoverable drafts, lesson materials, Lichess snapshots, journal, skill and strength, custom ratings, and occurrence-specific guest and combined-booking lifecycle. The source implements one owner-scoped combined occurrence, not duplicate attendance, time or charges. Superseded source bookings remain immutable history, not cancellations.

## Exact lock review under ADR-0020

| Artifact | SHA-256 / immutable commit |
|---|---|
| Previous accepted source | `2e7c2a6d3a395f4e2f3e3ab6c2555e88968ec2b2` |
| Previous complete schema lock | `069a51a4576c6c9bcdca7c8735b8cc70b4fa556806e665887bacf124ec6f4edd` |
| Distinct proposed accepted source | [`e74e542161c7c5171396b8706730ef8170dda088`](https://github.com/itshak/ChessCoachPal/commit/e74e542161c7c5171396b8706730ef8170dda088) |
| Proposed exact complete lock | `fea15727f342f257a2a284d97b0f97e378f51fde46c2c90db56e7f5ae48529ea` |
| Proposed fresh baseline SQL | `a3ef2ad98f45d7873e177fcb3bc180c1ba727ad9530541d54a9b5b7f6d9f96a8` |
| Proposed transition manifest | `10badd45fb228e82c7458ea1d704527f26a3e3dd88b34a3fa18ffbc25ba35dd7` |
| Actual Supabase regenerated TypeScript | `77b04908e188bd434671cb64a33aef9ab826d09e3e08a2f598ff7007c5d0a84e` |

The inactive implementation at [`844fecf5`](https://github.com/itshak/ChessCoachPal/pull/304) passed all 11 hosted workflows. The proposed composed SQL preserves the exact old SQL plus digest-pinned inputs without synthetic fixtures or independent live transactions; [actual fresh Supabase rehearsal 52622456239](https://github.com/itshak/ChessCoachPal/actions/runs/52622456239) generated 141 tables, 1535 columns, 23 enums, all RLS enabled, typecheck/build and 2+11+1 signed browser/MCP checks. The local PG17 independent fresh and staged catalogs match exactly; real hosted platform differences are normal extension/default grants and pgcrypto deparse differences. Both synthetic lock-wait races, independent populated target restore, legacy grade conversion and exact common identity/receipt preservation passed. No new anonymous/PUBLIC table or routine grants. Physical real-device AT and actual client acceptance remain distinct from Chromium/MCP contract acceptance.

The exact two lock files are now admitted by the independent base permit. Canonical SQL and current lock remain unchanged in this decision commit. The implementation must preserve both accepted source histories, incorporate this exact base review, adopt the exact lock and types, and pass the complete final release checks. Do not reuse this permit for a later change. The final cutover on any real target is separate, recoverable, explicitly operator-controlled; no historical per-feature SQL rollout, no automatic data deletion, no permission expansion, no implied production acceptance from this source decision.
