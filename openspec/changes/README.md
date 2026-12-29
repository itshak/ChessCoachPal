# ChessCoachPal OpenSpec: active work and acceptance tracker

**Updated 2026-11-29 (merged source checkpoint).** The [consolidated schema](archive/2026-11-21-consolidate-final-preproduction-saas-schema/SOURCE_ACCEPTANCE.md) is frozen on [merged main](https://github.com/itshak/ChessCoachPal/commit/0147c7aa34f680b6defa9f202f28c64e9fc6b5ba). [ADR-0019](../../docs/adr/0019-single-final-schema-and-commercial-entitlements.md) and the schema lock govern changes. The older 2026-11-19 freeze proposal was superseded, not separately completed. The current exact source lock is [ADR-0038](../../docs/adr/0038-material-library-source-review.md), separately approved in #276 and activated in merged #275.

**November 27 evidence and open decisions:** see [the current source status](../../docs/OPENSPEC_SOURCE_REMAINING.md). The source freeze was advanced by [ADR-0037](../../docs/adr/0037-online-rating-budget-cadence-source-review.md); the dated lock references below describe the earlier checkpoint.

## Current evidence

- [PR #115](https://github.com/itshak/ChessCoachPal/pull/115) merged the source and active lock after all five exact-head workflows and an independent two-boot structural comparison. The frozen baseline has **105 public relations**, 60 directly typed and 45 classified as SQL-only. PR #113 remains historical; its regression was ported, not merged.
- This is a source freeze, not a private-beta migration, paid checkout, or deployment. ADR-0017 still requires separately approved private reconciliation and independent off-host restoration.

- [Workplace Context / Studio retirement](archive/2026-11-18-add-workplace-context-and-retire-studio/SOURCE_ACCEPTANCE.md) has passed source acceptance; live mapping and deployment remain separate.

## Eleven previously tracked active feature changes, no planned DDL

| Active OpenSpec change | Schema authority | Remaining feature/acceptance work |
| --- | --- | --- |
| [Temporal enrollment, credit-safe lifecycle](2026-11-19-temporal-enrollment-credit-safe-lifecycle/proposal.md) | P0 and reviewed ADR-0022 | [Verified source milestones](2026-11-19-temporal-enrollment-credit-safe-lifecycle/SOURCE_ACCEPTANCE.md), including exact same-day completed recovery; archived-credit settlement decision and separately authorized live acceptance remain open |
| [Workplace import enrollment](2026-11-19-enforce-workplace-enrollment-on-student-import/proposal.md) | P0 and reviewed ADR-0023 | [Source criteria verified](2026-11-19-enforce-workplace-enrollment-on-student-import/SOURCE_ACCEPTANCE.md); Contacts CRM legacy coordination, authorized private reconciliation and live acceptance remain open |
| [Contacts and billing identity](2026-11-18-replace-families-with-contacts/proposal.md) | Handed to P0 | [Source criteria verified](2026-11-18-replace-families-with-contacts/SOURCE_ACCEPTANCE.md); coordinated legacy mapping, private reconciliation and authorized operator acceptance remain open |
| [Scoped student/contact portal](2026-11-18-scope-student-contact-portal/proposal.md) | Handed to P0 | [Source milestones verified](2026-11-18-scope-student-contact-portal/SOURCE_ACCEPTANCE.md); privacy-reviewed durable audit, ingress and authorized legacy reconciliation remain open |
| [Workplace compensation/billing](2026-11-18-implement-workplace-compensation-and-billing/proposal.md) | Source implemented; operator gates open | [Signed compensation and billing source acceptance](2026-11-18-implement-workplace-compensation-and-billing/SOURCE_ACCEPTANCE.md); real legacy mapping, reconciliation and cutover remain separate |
| [FIDE and national ratings](2026-11-18-introduce-fide-national-ratings/proposal.md) | Handed to P0 | Approved provider adapters, provenance, official evidence and parity |
| [Automatic online ratings](2026-11-18-automate-online-rating-sync/proposal.md) | P0 and reviewed ADR-0029 | [Manual/history source and worker boundaries](2026-11-18-automate-online-rating-sync/IMPLEMENTATION_PROGRESS.md); durable consent, production admission, scheduling and provider/operator gates remain open |
| [Daily coaching workflows](2026-11-18-improve-daily-coach-workflows/proposal.md) | P0 and reviewed ADR-0030 | [Verified Today queue, close, evidence and archived-learner source](2026-11-18-improve-daily-coach-workflows/IMPLEMENTATION_PROGRESS.md); linked Online Ratings freshness policy and later real-client/operator acceptance remain open |
| [Professional coach workflows](2026-11-18-extend-professional-coach-workflows/proposal.md) | Handed to P0 | Recurrence editing, approved reports, reconciliation and audit |
| [Multilingual support](2026-11-17-introduce-multilingual-support/proposal.md) | Handed to P0 | Full translation/RTL/a11y, stable MCP presentation and reports |
| [Coach branding/redesign](2026-11-18-explore-brand-and-redesign-coach-ui/proposal.md) | No planned DDL | Approved design comparison, staged implementation and a11y |

**Sequence:** Workplace Context is source accepted. Continue one feature proposal at a time according to dependencies and verified acceptance evidence. Federation identity and official rating evidence precede automated online refresh. Update the same web/MCP service, verify authenticated parity, and archive individual proposals only after their source merges and tests. File a reviewed ADR for any unexpected physical schema need instead of editing the locked baseline.

**Scope:** centrally operated SaaS under [ADR-0018](../../docs/adr/0018-operator-only-saas-and-tenant-scaling.md), teacher UUID tenant with SQL and shared-domain controls, one operator-managed schema, MCP-first parity under ADR-0003, no pre-v1 compatibility layer, no automatic release.

## Additional active changes

- [Online rating scheduler execution slice](schedule-online-rating-sync-worker/proposal.md): default-off packaged runner and isolated scheduler verification remain open; does not replace the parent online rating proposal.
- [Coaching locations, mixed-mode attendance and financial contract consolidation](2026-12-01-mixed-mode-attendance-and-financial-contracts/proposal.md): revised December 2 after pinned source review. One proposed P0 schema successor, no compatibility; complete location/attendance/recurrence and consolidate native finance, invoice and credit authorities. Coordinate all downstream proposals; exact ADR-0020 review and separate operational cutover required.

Redesign #273 is merged and deployed in v0.2.1, but the owner rejected the actual Home/Students/Materials visual experience. [P0 page-by-page workspace rebuild](2026-11-29-rebuild-coach-workspaces-from-first-principles/proposal.md) is the corrective implementation slice of the parent; no new brand exploration, no DDL. Agents execute the corrective change autonomously through technically gated v0.2.2 deployment; owner reviews only the deployed website. Keep both active until live visual acceptance. A genuine schema need requires stopping and explicit owner approval under ADR-0019/0020. Prioritize this P0 over unrelated new features. There are fourteen active change directories and twenty-three archived changes after the corrective proposal.

## Newly source accepted

- [Teacher-owned material library](archive/2026-11-27-organize-teacher-owned-material-library/SOURCE_ACCEPTANCE.md) merged as #275 after complete exact integrated CI, E2E, catalog, restore and independent ADR-0038 review. Canonical [requirements](../specs/material-library-organization/spec.md) are active. Remaining release-hardening tests (additional adversarial RPC/concurrency and Unicode permutations, keyboard/assistive technology, localized visual and real-client acceptance) remain explicit; see the archived test matrix and active redesign/source-status tracker. No live rollout authorized.

- [Approved workspace persistence and integration](2026-12-14-reconcile-approved-workspace-persistence/proposal.md): December 14 visual approval for Students and Lessons; candidate schema crosswalk and no-DDL integration requirements. Coordinate with the active exact-successor review; no new DDL authorized.
