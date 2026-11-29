# Implementation tasks — P0 corrective redesign

All items are intentionally unchecked; this is a new proposal, not completed implementation. The original approved brand/foundation is locked. Coordinate independent route owners and shared shell owner; integrate in reviewable slices with exact checks.

## 0 — Inventory and agent design verification
- [ ] Pin v0.2.1 and approved prototype/PR #248/#273; reproduce rejected screens with synthetic data.
- [ ] Inventory every actual page, nested state/dialog, legacy component and visible control; publish operation→destination/service/API/MCP/test crosswalk and route coverage check (28 baseline pages).
- [ ] Review actual current public/portal/auth/consent and alternate error/loading routes; decide intentional retain/merge/drop navigation entry points; no unsupported feature deletion.
- [ ] Produce interactive page-specific designs and populated/empty fixtures for all screens; select and verify IA, visible/conditional/on-demand decisions, per-screen action/density budget and prominent centered workplace design autonomously.
- [ ] Record agent batch review decisions; iterate and implement without waiting for owner approval; no new palette or foundation exploration.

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
- [ ] Full responsive and multilingual visual matrix; compare actual production build with agent-reviewed page-specific design; resolve agent-observed defects before deployment.

## 5 — Acceptance and release preparation
- [ ] Complete screen/operation matrix and accessible visual artifact index, meaningful screenshot comparisons, route inventory completeness guard, agent visual acceptance evidence.
- [ ] Signed browser↔MCP tests for relocated/new actions, full functional regression and security, exact schema freeze/strict inventory, i18n/lint/typecheck, unit/E2E, Compose and restore.
- [ ] Resolve agent/automated review; record actual assistive/native-client limitations separately, no fake completion.
- [ ] Complete exact-commit release and deploy v0.2.2 through normal workflow after all technical and agent visual gates; retain existing database unless separately approved schema change and operator procedure require otherwise. Verify live version and health.
- [ ] Owner reviews the deployed website only; fix feedback and reconcile parent proposal, canonical UX spec and status docs; archive only after final live-site acceptance.

## Stage 0 evidence — 2026-11-29, first visual batch (historical preview evidence; owner review deferred)

- Baseline inspected: v0.2.1 commit `b08745edf4f2bcfacaa25534cd36f57e23aabaf0`; original prototype reference PR #248 at `21224f9047ab63462eb1bfb8a626edbd421516ae` (superseded by #273). No brand/library reopening.
- Git tree inventory confirms 28 baseline page entry points (18 teacher, 10 public/legal/portal): teacher account, ai-connections, billing, billing/[id], coaching, coaching/lessons/[id], contacts, dashboard, events, events/[id], events/new, help, learning, reports, schedule, settings, students, students/[id]; other design-lab, hosting, login, offline, landing, portal/[token], reset-password, try, privacy, terms. Nested states/dialogs/operation crosswalk remain incomplete.
- Source findings: TeacherNav remains embedded in WorkspaceShell; dashboard retains the generic workspace CTA and date form; StudentDirectory mounts AddStudentForm alongside the directory; learning/page.tsx mounts provider, library, study and evidence panels together. These are source observations, not a rendered production baseline comparison.
- First candidate: standalone interactive synthetic review of shell/Home/Students/Materials delivered separately to owner with 42 screenshots, screenshot index and reproducible Chromium/Playwright script and JSON results. Proposed read-first hierarchy, centered workplace trigger, conditional inspector, explicit focused editors and separated library/source/assignment views. No production API, Ark UI runtime, or persistent writes exercised; other route destinations are placeholders. Font availability may differ from production.
- Local preview verification: 72 cases (12 viewport/locale/theme combinations × 3 screens × 2 states); 320–1920 CSS px including 800/1279/1280 boundaries; en/he RTL/ru, light/dark; no horizontal overflow; trigger centered (0 px measured offset) and 53.5 px high; conditional inspector, no embedded empty-state form, square chessboard cells, targeted navigation/filter/editor/scope/collection/agenda smoke passed; no page errors. This is a sampled preview matrix, not complete production visual or functional evidence. Artifacts are not yet in repository CI.
- Historical blockers at preview checkpoint: owner approval was previously required (superseded by the decision below); complete operation crosswalk remains outstanding. Direct repository clone unavailable in this execution environment; no production build, signed browser/MCP test, schema audit, or full regression run performed. No production components, schema or deployment changed at that checkpoint. Keep every task unchecked until its full criteria are satisfied; preserve this proposal and parent as active.

## Governing execution decision

**Owner decision — 2026-11-29: autonomous execution; deployed-site review only.** Agents own design decisions, iterative visual critique, implementation, automated verification, integration and safe v0.2.2 deployment. No intermediate human design approval, screenshot review, batch sign-off or manual owner test is required. The owner will review only the actual deployed website and report defects. This supersedes earlier human review stops for this redesign, not locked brand decisions, business-action confirmations, authorization, exact-commit technical gates or release/deployment safety procedures. The owner authorizes the normal v0.2.2 deployment after all technical and agent visual gates pass, retaining the existing database. Keep the redesign open until actual live-site owner acceptance; do not claim such acceptance or archive prematurely.

**Schema exception — mandatory stop and owner decision.** Keep the schema frozen by default. If implementation reveals a genuine schema need, do not dismiss it because of the lock, invent missing facts, silently omit required capability or build a workaround solely to avoid the lock. Stop implementation and present the concrete workflow, current schema/service limitation, alternatives (including no-DDL), recommended minimal schema change, rationale, affected data/contracts/RLS/MCP, risks, existing-data handling, migration/recovery and test plan. Obtain explicit owner approval before any schema-changing implementation. If approved, follow ADR-0019/0020 exact-successor change control and the applicable operator-approved migration/cutover process; do not edit or bypass the freeze guard, lock or permit ad hoc. If no change is needed or approved, retain the existing lock. Genuine access/security/technical blockers fail closed and must be reported; no fabricated evidence.

## Bulk source implementation checkpoint — 2026-11-29

One integrated source batch, not independently committed UI experiments. Existing domain services and schema retained. Semantic shell replaces the legacy toolbar wrapper, with a centered Ark UI workplace dialog, scope read/write guards, search and independent utilities. Student creation is a focused route; profiles expose separate reading destinations for history, ratings, relationships, finance, progress and reports. Materials, Lessons, Calendar, billing, Settings and Account mount selected workflow views instead of their entire panel stacks. Home demotes the administrative summary and date form. Existing operation components are retained; new view fragments and legacy aliases support navigation. Connections is discoverable from the shell. All three locale catalogs updated. Signed E2E tests are adapted to the new destinations and selector, retaining business assertions; an additional production-browser test covers focused mounting, Back and 13 teacher destinations at three widths.

Source checks in the isolated checkout: TypeScript parse diagnostics zero across 68 changed TypeScript/TSX files at first pass; i18n catalogs agree (3555 messages per locale); literal audit passes with no new hardcoded UI text; MCP strict inventory 145/145 endpoint families, 62/62 canonical workflows and 93/93 historical checklist entries; 28 parity guard tests and 67 schema guard tests pass; canonical, attendance, final schema inventory and cutover audits pass. These source-inventory results are not fresh signed browser/MCP results. No schema/migration/lock changes and no discovered need for a schema exception.

Still open: complete operation crosswalk and every route disposition; visual redesign and evidence for secondary/public/portal/error variants, deeper record-specific editors, full screenshot matrix and autonomous comparison. The production-browser test has not yet run in this checkout. GitHub hosted CI must verify exact source with dependency install, lint/typecheck, unit, signed browser/MCP, build and other required gates. No merge, archive, production deploy or owner acceptance implied. Keep unfinished checklist items open.


## Integrated build repair and secondary/public source batch — 2026-11-29

Exact previous implementation commit `0da25dbc1a26be252bcd2c7bf7b5e93b08142e7e`: CI, E2E, adaptive review and fresh Compose all failed at the same TypeScript error in MaterialLibraryNavigation (mis-scoped translation hook); no browser runtime results were produced. Security history and backup/restore passed. Corrected hook scope and updated relocated test paths for recurrence management, federation ratings, saved private reports, contact editing, student payer assignments and credit deep links. No business API or schema mutation.

Additional production source changes: read-first selected contact identity with explicit edit and mobile Back, payer stale-response guard, event rows and report metrics; public landing, login/recovery, hosting/try, legal shell, offline, error/not-found and permission-scoped portal navigation use the approved identity and tokens. Public content and access checks preserved. Source inventory `screen-coverage.json` records all 28 page dispositions and grouped API/MCP/evidence mappings from the existing parity registry; `lib/workspace-screen-inventory.test.ts` checks route coverage and these references. This is not a complete control-level operation crosswalk.

Expanded `e2e/workspace-rebuild.spec.ts` for empty teacher desktop/tablet/phone plus Russian, Hebrew and light; populated learner/session/material via delegated MCP; signed-out public/recovery/unavailable pages. Images use synthetic test fixtures and are uploaded by the existing shell screenshot artifact step. Test implementation is not evidence of successful execution. All new exact-commit CI/build/browser/security/Compose/recovery and screenshot inspections remain pending. Full per-control map, deeper secondary editors, all nested/public/hosted/portal fixture permutations, contrast/assistive technology and agent review are still open. No deployment, release or archive before required gates.


## Integrated runtime and visual correction batch — 2026-11-29

Previous exact source `e35aad2a1481294b437a4ca1e027ee7c835f2b66`: CI, adaptive Home/Calendar review, security history, backup/restore and fresh Compose all passed. E2E run [46278897624](https://github.com/itshak/ChessCoachPal/actions/runs/46278897624) ran 484 cases (476 passed; eight failed). No waiver or archive. Reviewed logs for all eight. Fixed focused-view destinations in coaching, session completion and learning regressions; forced actual document reload after locale updates and installing historical-import request fault; updated security MCP handoff to the directly reachable #security view and checked it using its complete returned URL; restored localized Manage workplaces keyboard link inside the workplace dialog and retained stale CAS/fallback assertions; corrected calendar locator to wait for one visible production board.

Retrieved the 174-PNG production-shell-screenshots artifact (ID 15317757437), inspected a 12-frame core-workspace sample (English desktop empty/populated and English/Hebrew mobile). Rejected actual loading-placeholder frames, the empty material inspector, mobile collections preceding the catalog, duplicate Home Calendar link and quiet review wall. Source revisions: suppress inspector without a selected/detail/editor record; prioritize catalog on mobile and increase list width; mark loading surfaces and wait for them in screenshot tests; group quiet Home review categories behind one disclosure without suppressing active/warning/unavailable records; keep explicit date views open; add payer read-first view. New CI index/manifest binds synthetic screenshot artifact to source and per-file digest. Index is not visual sign-off. Re-review regenerated production frames, remaining route/state permutations, assistive technology and contrast are open.

`screen-coverage.json` now covers all 166 parity-registry API entries including existing browser-only/system/external boundaries, and all 44 reviewed gateway tool destinations. The inventory test enforces exact set coverage and existing evidence references. This is still a source crosswalk, not independent reachability proof for each control. No new business routes, permissions, schema or migration. No deployment before exact candidate technical and visual gates; no owner review requested.
