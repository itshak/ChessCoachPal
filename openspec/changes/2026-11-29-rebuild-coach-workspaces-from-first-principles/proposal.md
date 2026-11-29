# Rebuild every coach workspace from first principles

**Status:** Proposed for owner review; implementation and visual acceptance pending.
**Priority:** P0 — corrective product UX milestone; proposed target v0.2.2 (not a release authorization).
**Baseline:** deployed v0.2.1, exact source `b08745edf4f2bcfacaa25534cd36f57e23aabaf0`; [#273](https://github.com/itshak/ChessCoachPal/pull/273) integrated the first redesign, [#275](https://github.com/itshak/ChessCoachPal/pull/275) implemented persistent materials, [#279](https://github.com/itshak/ChessCoachPal/pull/279) released them.
**Authority:** this is the page-level corrective implementation slice of [the original redesign](../2026-11-18-explore-brand-and-redesign-coach-ui/proposal.md). Its approved decisions stand. Do not repeat logo, palette or library exploration. The parent retains outstanding acceptance; this change owns the entire corrective screen architecture and its independent acceptance evidence.

## Why

The owner reviewed the live Russian desktop Home, Students and Materials screens and rejected the result. The deployed assets are new, not stale: the previous implementation mounted a new shell over legacy content. Home exposes quiet administrative checks and date forms as a wall of content; Students displays a large empty card beside a permanently open registration form; Materials stacks collection-management buttons and all Lichess/evidence forms underneath the catalog. The workplace selector is a tiny native select inside a legacy toolbar. Passing functional tests proved operations, not product design. This is a failed visual acceptance milestone, not a failure of the canonical domain model.

## Outcome

Rebuild information architecture, page composition and interaction hierarchy around the coach's decisions: what to teach next, whom to teach, what has been learned, what to record, and what genuinely needs attention. The website is the fast, trusted viewing/editing surface of an MCP-first teaching assistant. It is not a generic ERP, CRM, task manager, debug console or collection of API forms.

- Preserve approved Ark UI, Graphite/Iris/Champagne, Inter + Hebrew fallback, Mentor & Pupil and compact logo, dark default/light first-class.
- Own all 28 existing page entry points (18 teacher pages and 10 other public/auth/portal/legal/preview pages) listed in [screen inventory](screen-inventory.md). Review nested dialogs, states, shared components, error/loading/not-found routes, consent and portal flows too. No page is exempt merely because it passed E2E.
- Replace legacy compositions from a blank page-level design, retaining shared service functions and reusable business validation, not the old component tree. Require a read-first center and useful right inspector for record-oriented desktop screens, two-pane tablet, dedicated single-pane mobile; deliberate focused exceptions, not an empty third pane.
- Make the selected workplace the primary centered shell control across all teacher workspaces; keep scope distinct from authorization, identity, group membership and historical attribution.
- Decide screen-specific visible/conditional/secondary/advanced elements and action entry points. Keep essential, useful, low-cost information visible; hide controls and infrequent complexity, not important data or access to functionality. No arbitrary hiding of risk, source, status, permissions, dates, privacy or errors.
- Review navigation and retire duplicate *presentation entry points* only with a documented replacement and reachable flow. Preserve every supported website and MCP business capability; no deletion of data, contracts, entitlements or features under cover of minimalism.
- Design every screen with realistic empty and populated synthetic fixtures, then wire actual production components to those same cases. Compare real rendered production pages against approved page-specific designs, not screenshots of a separate mock alone.

## Deliverables and dependencies

[Design](design.md) defines the shell, behavior and constraints; [screen inventory](screen-inventory.md) is the route-by-route design contract; [acceptance](acceptance.md) is a mandatory visual/functional gate; [tasks](tasks.md) is the execution sequence. Coordinate daily/professional coaching, material-library, workplace, contacts, portal, compensation, multilingual and rating proposals without taking over their unresolved domain work.

No schema, migration, lock, provider activation, production data change, price change, or compatibility adapter. ADR-0003/0007 parity, ADR-0017/0019/0020 and the active ADR-0038 lock remain binding. Existing website and MCP operations use the same typed services. If genuinely missing domain data prevents an approved display, show unknown/unavailable truthfully and file a separately scoped dependency; never fabricate statistics or redesign the database as a shortcut. Keep real native-client acceptance distinct.

## Gate

Owner reviews page-specific interactive previews and navigation decisions before implementation per batch, then reviews actual production-component screenshots and representative flows before final visual acceptance. No reopening settled brand decisions. Functional CI is necessary but not sufficient; neither archive nor release designation may assert visual completion while an in-scope page is rejected/unreviewed. A later release uses normal exact-commit gates and separate deployment authorization; retain the current database cohort.
