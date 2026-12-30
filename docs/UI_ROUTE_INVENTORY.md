# Canonical UI route inventory

Generated from [UI_ROUTE_INVENTORY.json](UI_ROUTE_INVENTORY.json) (`node scripts/ui-route-inventory.mjs --write`). This is the durable route-level design ledger. Update the JSON as each exact candidate is independently reviewed; the CI guard rejects unlisted or stale app pages and unsupported verification claims. Never promote shell-only work to a verified route.

**Production:** `0.4.0-rc.2` / `e0411611cfe58a7b237afffa68eefaf6578af694`  
**Review source checkpoint:** `00231f920a7056591a91594f07c4d8af4fd7882c` (not deployed).

**28 actual app page routes.** NOT_REDESIGNED: 0 · PARTIAL: 19 · REDESIGNED_PENDING_VISUAL: 8 · VERIFIED: 0 · INTENTIONALLY_GATED: 1.

- **NOT_REDESIGNED** — Retained existing design, no current redesign acceptance.
- **PARTIAL** — Existing page with shared shell or some targeted work; specific route not yet fully redesigned or visually accepted.
- **REDESIGNED_PENDING_VISUAL** — Substantive route-specific source redesign implemented. Exact visual, responsive and accessibility acceptance still open.
- **VERIFIED** — Actual exact-commit route/state evidence, including all required acceptance dimensions and real-device limitations explicitly adjudicated. Never assign from CI status or shell alone.
- **INTENTIONALLY_GATED** — Internal reference/technical route excluded from public production design; explicit gate and rationale still required.

## All actual pages

| Route | Area | Status | Required visible states | Shared foundations | Remaining acceptance |
|---|---|---|---|---|---|
| `/` | public | **REDESIGNED_PENDING_VISUAL** | Public landing hero, product illustration, feature cards, source/licence footer; no pretend teacher data | PublicFrame, BrandMark, LanguageSwitcher, LibraryIcon, shared CTA tokens | Desktop/mobile all widths, EN/HE/RTL/RU, system light/dark, keyboard, public CTA, axe, real AT |
| `/account` | teacher | **PARTIAL** | Profile, avatar, security/password/MFA, plan/entitlement, language, theme, notifications, data export/import/restore/lifecycle and connections | WorkspaceShell, WorkspaceViews, AccountSettings, account MFA, shared forms and Ark, shared compact date range or InlineCommitActions | Existing account safe workflows plus focused form aesthetics, device/keyboard/AT |
| `/ai-connections` | teacher | **REDESIGNED_PENDING_VISUAL** | MCP endpoint and current connection, unconnected/connected/revoked, provider scopes, calendar feed, copy/revoke/rotate, errors | WorkspaceShell, AgentConnections, shared SelectableCopyField, LibraryIcon, Ark | Actual OAuth/connection fixtures, no claim native client, locale/theme and AT |
| `/billing` | teacher | **PARTIAL** | Invoices/ledger/credits, empty or mixed currencies, draft/posted/partial/refund receipt/settlement, export and payment settings | WorkspaceShell, WorkspaceViews, NativeInvoiceDraftEditor, NativeFinanceLedgerPanel, InvoiceList, Ark, RecordDialog, CompactEmptyState, icon actions | Scope/amount correctness, action hierarchy, actual empty/populated mobile and keyboard/AT Payment dialog keyboard/focus, discard guard; secondary export icon. Finance ledger and mixed-status states remain partial. |
| `/billing/[id]` | teacher | **PARTIAL** | Invoice lines, payer/currency/status, draft/posted/paid/partial/voided, payment/credit allocation, reviewed actions, denied/not found | WorkspaceShell, NativeInvoiceDetail, shared back action, Ark | Actual synthetic detail screenshots and signed finance/keyboard/AT; route-specific layout still review |
| `/coaching` | teacher | **PARTIAL** | Lesson list, upcoming/recorded, capture=1, completion, empty, review/confirm, combined/superseded records, management/group/workplace, stale drafts and boundaries | WorkspaceShell, WorkspaceViews, lesson capture/detail instruments, Ark controls | Focused task/empty/populated screenshots, edit/cancel safety, keyboard/AT, no direct proof of new route-wide redesign |
| `/coaching/lessons/[id]` | teacher | **PARTIAL** | Scheduled/prepared, completed, archived, cancelled, superseded originals, combined occurrence links, attendance, notes, multiple materials, corrections/finance, unauthorized/not found | WorkspaceShell, lesson detail and review components, RecordLink, shared primitives | Real synthetic combined/deep detail, no duplicate attendee/payment, focus and AT, narrow/RTL |
| `/contacts` | teacher | **PARTIAL** | Empty/populated directory, search, guardian/payer/independent relationships, add/edit/link/unlink/grant/revoke, validation/denied | WorkspaceShell, ContactsManager, RecordDialog, Ark, shared secondary page tokens | Route-specific screenshot and interactive parity, keyboard/mobility, AT |
| `/dashboard` | teacher | **REDESIGNED_PENDING_VISUAL** | Verified empty 7-day window, partial/unavailable/unknown next, populated future/past/projected, date ranges, quiet or active attention, preparation/record inspection, direct add lesson | WorkspaceShell, RouteMasterDetail, AdaptiveAgenda, DayStamp, Disclosure, shared coach CTA/quiet states, CompactEmptyState | Actual RU390 owner case, canonical window negative tests, direct composer, populated and unknown, all profiles, keyboard/AT Shared verified-window compact empty surface; current exact visual pending. |
| `/design-lab` | internal-gated | **INTENTIONALLY_GATED** | Explicit development-only admission guard; design reference, not public production preview | historical synthetic design lab | Verify production denial and no real data; no production redesign/acceptance claim |
| `/events` | teacher | **REDESIGNED_PENDING_VISUAL** | Empty/upcoming/past/cancelled, new action, calendar crosslinks, event/RSVP status | WorkspaceShell, RecordLink, LibraryIcon, shared secondary page styles, CompactEmptyState | All profiles, actual empty/populated row, keyboard+AT Verified-empty compact CTA and real list failure distinct; signed populated route parity pending exact candidate. |
| `/events/[id]` | teacher | **PARTIAL** | Event details, edit, invitation, RSVP, attendance/status, cancel, expired/foreign/not found | WorkspaceShell, EventDetailClient, shared back action and Ark | Real dynamic event detail, recipient scope, all profiles keyboard/AT Audience read failure no longer becomes empty audience. Detail workflow still partial. |
| `/events/new` | teacher | **PARTIAL** | Create title/date/location/audience, optional invite/RSVP, invalid input/permission, cancel and reviewed single write | WorkspaceShell, NewEventForm, EventForm, Ark controls, shared back action | Focused form keyboard/mobile, date/RTL, real test fixtures, AT Audience read failure no longer becomes empty audience. Focus/layout/creation still partial. |
| `/help` | teacher | **REDESIGNED_PENDING_VISUAL** | Feature guidance grouped, contextual links and connection support; internal release boilerplate removed | WorkspaceShell, LibraryIcon, shared record section/link styles | Review concise discoverability and keyboard/AT, no stale product promises Compact title-first link rows; existing guidance retained, visible redundant action removed. Exact visual/focus pending. Restored previously missing billing-payment help anchor, accurate current OAuth/MCP guidance. |
| `/hosting` | public | **PARTIAL** | Hosted/access-mode explanation, account/source actions; inherited legacy content hierarchy | public document frame, BrandMark, shared CTA/card styles | Visual review and deliberate route composition, locale/theme, keyboard, AT |
| `/learning` | teacher | **PARTIAL** | Library empty/populated, folder/collections, material details/editor/board, direct homework query, evidence, Lichess unavailable/connected, reviewed puzzle import/publish and goals | WorkspaceShell, WorkspaceViews, LearningMaterialsCatalog, GigaBoard, RecordLink, Ark | No loss of board interaction, source consent/retry, mobile and desktop actual fixtures, keyboard+AT |
| `/login` | public-auth | **REDESIGNED_PENDING_VISUAL** | Sign-in, signup, beta access code, no-code waitlist, forgot password, send/resend confirmation, verified/invalid/expired notice, loading and error; no changes to authentication | LoginForm, ArkInput/ArkButton, Button, Card, BrandMark, LanguageSwitcher | Hosted & self-hosted signup variants, all locales/themes, autofocus, keyboard, autofill, 200% reflow, real AT |
| `/offline` | public-system | **REDESIGNED_PENDING_VISUAL** | Offline/online recovery; no cached private HTML; retained implementation is not redesign acceptance | Cache-safe inline product palette and surface, retry Link; no network assets | Real offline/PWA, contrast and visual alignment, keyboard and AT |
| `/portal/[token]` | scoped-portal | **PARTIAL** | Valid learner/contact grants and payer scope, locale, schedule, shared material/report/payment, RSVP, expired/revoked/invalid grant and denied foreign access | portal frame, public tokens, scoped portal components | Synthetic valid/revoked/expired fixture, all locales/themes, mobile actions, AT; no private tokens/data |
| `/privacy` | hosted-public | **PARTIAL** | Hosted policy document; self-hosted not found; substantive legal text unchanged | legal layout, public document frame, BrandMark | Actual hosted fixture render, reading width/reflow, locale/theme, keyboard/AT |
| `/reports` | teacher | **PARTIAL** | Report type, scoped subject/period, unavailable evidence, draft/reviewed/published audience, sharing/revocation and export | WorkspaceShell, CoachingReportPanel, shared focused controls/tokens | Actual report preview, empty and deny paths, mobile/desktop/RTL, keyboard/AT |
| `/reset-password` | public-auth | **REDESIGNED_PENDING_VISUAL** | Checking, valid recovery session, expired link, mismatch, error, saving, success | shared auth frame, ArkInput, Button, Card, BrandMark | Active/expired recovery on disposable Auth, keyboard, locale/theme, real AT |
| `/schedule` | teacher | **PARTIAL** | Agenda/week/month/day, today/prev/next, no sessions, incomplete projection, add via create=1, group/guest mixed roster, combine, recurrence slots/makeup, view/edit/cancel/materialize, stale/foreign/failure | WorkspaceShell, WorkspaceViews, CanonicalScheduleBoard, DayStamp, Ark controls, shared compact date range or InlineCommitActions | Targeted layout and direct composer, civil dates/DST, keyboard + real AT, all mobile views and populated/error screenshots |
| `/settings` | teacher | **PARTIAL** | Teaching/scheduling policy, workplace defaults, billing and compensation, inherited vs specified, explicit review and stale/errors | WorkspaceShell, WorkspaceViews, NativeDefaultsEditor, policy forms, Ark | Preserved existing view tabs; review each nested form, mobile, keyboard, AT |
| `/students` | teacher | **PARTIAL** | Empty, active/paged/archived roster, no-match, add name, filters, scope, search and navigation | WorkspaceShell, StudentDirectory, StudentKeyboardScope, RecordLink, Ark form controls | Prior redesign candidate retained; exact new shell and route audit, long names, keyboard focus, 200%, AT |
| `/students/[id]` | teacher | **PARTIAL** | Overview, history, ratings/automatic strength, custom ratings, learner evidence/skills/goals, materials, private journal, relationships/contacts/portal, finance, reports, edit/archive/remove and missing/unknown/foreign | WorkspaceShell, RouteMasterDetail, StudentOverviewInstruments, RecordLink, shared workspace views | Full deep screenshots across profiles, real sequential/arrow focus, long names, 200%, AT; no claim from inherited UI |
| `/terms` | hosted-public | **PARTIAL** | Hosted terms document; self-hosted not found; substantive terms unchanged | legal layout, public document frame, BrandMark | Actual hosted fixture render, reading width/reflow, locale/theme, keyboard/AT |
| `/try` | public | **PARTIAL** | Public entry page, sign-in/hosting paths; no synthetic teacher data | public document frame, BrandMark, shared CTA styles | Visual review and information hierarchy, locale/theme, keyboard, AT |

Source files and per-route desktop, mobile, locale/RTL, theme, keyboard, automated accessibility, real AT and exact receipts are explicitly recorded in the [machine-readable inventory](UI_ROUTE_INVENTORY.json). All current candidate evidence is pending or intentionally excluded; historical CI cannot qualify a new visual candidate.

## Additional user-facing surfaces (not page.tsx)

- `/oauth/authorize` — **NOT_REDESIGNED**. Browser OAuth consent, signed out/redirect, invalid client/scope, denial and approve; not page.tsx Real consent UI review; preserve PKCE/scopes/CSRF and no external account authorization during visual tests.
- `/auth/confirm` — **PARTIAL**. Email verification/recovery link redirect, invalid/expired, safe next; destination redesigned pending visual Disposable link replay and actual login/reset destination; redirect only.
- `not-found / error / global-error / loading` — **PARTIAL**. 404, loading, retry, error, fatal error; private data not disclosed Actual route state visual/reflow/AT; error and not-found updated, global-error/loading retained.

## Protocol routes (not visual pages)

- `/.well-known/oauth-authorization-server`: Protocol/API JSON endpoint; preserve contract, not visual page.
- `/.well-known/oauth-protected-resource`: Protocol/API JSON endpoint; preserve contract, not visual page.
- `/.well-known/oauth-protected-resource/mcp`: Protocol/API JSON endpoint; preserve contract, not visual page.
- `/mcp`: Protocol/API JSON endpoint; preserve contract, not visual page.
- `/oauth/register`: Protocol/API JSON endpoint; preserve contract, not visual page.
- `/oauth/revoke`: Protocol/API JSON endpoint; preserve contract, not visual page.
- `/oauth/token`: Protocol/API JSON endpoint; preserve contract, not visual page.

## Design and milestone links

- [Shared production design system](PRODUCTION_DESIGN_SYSTEM.md) — reuse and acceptance, canonical primitives.
- [Current milestone review](../openspec/changes/2026-11-29-rebuild-coach-workspaces-from-first-principles/2026-12-30-complete-product-review.md) — current source change, observed defects and release gate.
- [Keyboard-first ADR-0041](adr/0041-keyboard-first-workspace-navigation.md).
