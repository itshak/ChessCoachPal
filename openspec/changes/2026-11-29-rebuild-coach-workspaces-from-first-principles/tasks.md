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
