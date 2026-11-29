# Implementation tasks — P0 corrective redesign

All items are intentionally unchecked; this is a new proposal, not completed implementation. The original approved brand/foundation is locked. Coordinate independent route owners and shared shell owner; integrate in reviewable slices with exact checks.

## 0 — Inventory and approval
- [ ] Pin v0.2.1 and approved prototype/PR #248/#273; reproduce rejected screens with synthetic data.
- [ ] Inventory every actual page, nested state/dialog, legacy component and visible control; publish operation→destination/service/API/MCP/test crosswalk and route coverage check (28 baseline pages).
- [ ] Review actual current public/portal/auth/consent and alternate error/loading routes; decide intentional retain/merge/drop navigation entry points; no unsupported feature deletion.
- [ ] Produce interactive page-specific designs and populated/empty fixtures for all screens; approve IA, visible/conditional/on-demand decisions, per-screen action/density budget and prominent centered workplace design with owner.
- [ ] Record batch review decisions; no implementation of unapproved visual batch, no new palette or foundation exploration.

## 1 — Unified shell and design primitives
- [ ] Replace legacy toolbar/nav wrappers with coherent desktop 3-pane, tablet 2-pane, mobile 1-pane architecture; appropriate focused exceptions and URL/focus/scroll/collapse handling.
- [ ] Center prominent accessible workplace selector, long name/search/reflow/stale/pending/error and actual shared scope service; independent utility cluster and dirty draft protection.
- [ ] Consolidate navigation/search/mobile Capture, consistent route labels and account/notification actions; remove duplicate legacy DOM.
- [ ] Implement shared page heading, list row, record inspector, evidence/timeline, empty/no-match/error/loading, contextual menu, focused editor and disclosure patterns; verify semantic tokens/contrast and locales.

## 2 — Core coach workflows (priority)
- [ ] Rebuild Home quiet/busy/adaptive/next lesson/attention and prep inspector; remove legacy date form prominence, redundant workspace CTA, administrative panels.
- [ ] Rebuild Students list/empty/filter/group and profile inspector; focused create/edit, history/ratings/learning/contact/financial/grant sections; preserve every mapped operation.
- [ ] Rebuild Materials as canonical library + source/assignment/evidence views; collection drilldown, selected chess detail, contextual management, no provider form wall; signed bulk/restore/import/template behavior.
- [ ] Rebuild Calendar focused views and event/lesson inspector, move slot/make-up and recurrence administration to explicit workflows.
- [ ] Rebuild Lessons register, detail, preparation, capture/completion and correction; preserve canonical attendance, evidence, draft/review/private note boundaries.
- [ ] Pass production-component visual and signed functional checks per batch before integration.

## 3 — Business and secondary workflows
- [ ] Rebuild Contacts directory/relationship inspector and access workflows.
- [ ] Rebuild Events list/detail/create and contextual RSVP links.
- [ ] Rebuild Finances list/ledger/credits/settlement and invoice detail, payment review; relocate policy and compensation without semantic changes.
- [ ] Rebuild Reports list/preview/composer, reviewed publication and export.
- [ ] Rebuild focused Settings (teaching/workplaces/groups/scheduling/financial policy), Account (profile/security/preferences/plan/data management), Connections (MCP/Lichess/calendar/provider), Help; remove duplicate forms and links only with proven replacements.

## 4 — Every remaining screen
- [ ] Redesign landing, login, recovery, portal, try, hosting, offline, privacy and terms with actual workflows and approved identity; no unsupported public claims.
- [ ] Review gated design-lab and all route variants, consent views, loading/errors/not-found, empty/long/archived states; no missing route disposition.
- [ ] Full responsive and multilingual visual matrix; compare actual production build with approved page-specific design; record owner acceptance and resolve rejection.

## 5 — Acceptance and release preparation
- [ ] Complete screen/operation matrix and accessible visual artifact index, meaningful screenshot comparisons, route inventory completeness guard, owner visual sign-off.
- [ ] Signed browser↔MCP tests for relocated/new actions, full functional regression and security, exact schema freeze/strict inventory, i18n/lint/typecheck, unit/E2E, Compose and restore.
- [ ] Resolve independent review; record actual assistive/native-client limitations separately, no fake completion.
- [ ] Reconcile parent proposal, canonical UX spec and status docs only after accepted implementation, archive only verified scope. Prepare v0.2.2 separately with exact workflow and explicit deployment authorization; retain existing database.

## Stage 0 evidence — 2026-11-29, first visual batch (pending owner review)

- Baseline inspected: v0.2.1 commit `b08745edf4f2bcfacaa25534cd36f57e23aabaf0`; original prototype reference PR #248 at `21224f9047ab63462eb1bfb8a626edbd421516ae` (superseded by #273). No brand/library reopening.
- Git tree inventory confirms 28 baseline page entry points (18 teacher, 10 public/legal/portal): teacher account, ai-connections, billing, billing/[id], coaching, coaching/lessons/[id], contacts, dashboard, events, events/[id], events/new, help, learning, reports, schedule, settings, students, students/[id]; other design-lab, hosting, login, offline, landing, portal/[token], reset-password, try, privacy, terms. Nested states/dialogs/operation crosswalk remain incomplete.
- Source findings: TeacherNav remains embedded in WorkspaceShell; dashboard retains the generic workspace CTA and date form; StudentDirectory mounts AddStudentForm alongside the directory; learning/page.tsx mounts provider, library, study and evidence panels together. These are source observations, not a rendered production baseline comparison.
- First candidate: standalone interactive synthetic review of shell/Home/Students/Materials delivered separately to owner with 42 screenshots, screenshot index and reproducible Chromium/Playwright script and JSON results. Proposed read-first hierarchy, centered workplace trigger, conditional inspector, explicit focused editors and separated library/source/assignment views. No production API, Ark UI runtime, or persistent writes exercised; other route destinations are placeholders. Font availability may differ from production.
- Local preview verification: 72 cases (12 viewport/locale/theme combinations × 3 screens × 2 states); 320–1920 CSS px including 800/1279/1280 boundaries; en/he RTL/ru, light/dark; no horizontal overflow; trigger centered (0 px measured offset) and 53.5 px high; conditional inspector, no embedded empty-state form, square chessboard cells, targeted navigation/filter/editor/scope/collection/agenda smoke passed; no page errors. This is a sampled preview matrix, not complete production visual or functional evidence. Artifacts are not yet in repository CI.
- Blockers: owner approval of this candidate and complete operation crosswalk are outstanding. Direct repository clone unavailable in this execution environment; no production build, signed browser/MCP test, schema audit, or full regression run performed. No production components, schema or deployment changed. Keep every task unchecked until its full criteria are satisfied; preserve this proposal and parent as active.
