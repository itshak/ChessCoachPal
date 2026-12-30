# Production design system — Agent 1 contract (draft)

Approved prototype: experiments/design-lab/src/prototype.jsx, prototype.css, brand.jsx. Production uses no prototype fixtures. Ark UI 5.37.0 is pinned; use its headless Dialog, Menu, Combobox, Field and Checkbox packages, with the application LocaleProvider. Keep existing shared exports and domain services intact.

## Shared API

- `components/ui/workspace-shell.tsx`: WorkspaceShell({utilities, children}) is mounted once by the authenticated teacher layout. Do not wrap pages again. Utilities slot retains the existing workplace selection, notification, account, language, theme and sign-out behavior. The scoped compatibility adapter hides the old header's route links only; do not change TeacherNav markup without coordinating replacement of this adapter.
- `components/ui/workspace-layout.tsx`: MasterDetail({master, detail, masterLabel, detailLabel, detailOpen, onDetailOpenChange, mobileDetail, onBack, backLabel, showDetailLabel, hideDetailLabel}). Caller owns selection, URL, fetching, editing, mobile detail navigation and restoring focus/scroll on back. Both panes are rendered but the inactive one is display:none. At 800px and above the inspector is optional; below 800px the explicit mobileDetail state chooses one screen. Do not place mutation logic inside the layout. Inspector is readable prose, history, relevant metrics and contextual actions, not a raw field dump.
- FocusedPage({children,className?}): max 720px, logical start. PageHeading({title,actions?,hideTitleOnMobile?}): opt in only for redundant tab titles; h1 remains accessible. Do not hide form or record headings.
- RecordTitle({title,subtitle?,actions?}), RecordSection({title,children}), MetricGrid + RecordMetric({label,value,context?}), RecordProse({children}), Timeline + TimelineEntry({title,when,children?}), StatusLabel({children,tone?}), ContextActions({children}), RecordRow({title,description?,meta?,selected?,onSelect}). LinkedRecord({href,title,description?}) uses Next Link and semantic Iris text; never embed actions inside RecordRow. Supply localized labels and format dates/numbers with current locale.
- BrandMark({size,alt?,className?,variant?}) and Wordmark({className?}). Both theme variants render in SSR-safe markup; CSS chooses visible asset. Existing Button and Card exports remain.

## Implementation decisions and coordination

Desktop >=1280: persistent logical-start navigation; tablet 800–1279: horizontal navigation; mobile <800: five 26px icon tabs with safe area. Main content scrolls normally. Search is an Ark modal that filters existing navigation destinations, not a record index; Ctrl/Cmd+K opens it. Capture leads to the existing coaching route until Agent 2 supplies the dedicated capture workflow. All existing route destinations remain available via navigation or More. Settings/account use start alignment; the Settings tab heading is visually hidden on mobile while remaining accessible. Agents 2/3 own adoption of master-detail, mobile headings and detail routing in their pages; Agent 4 owns materials hierarchy. Do not introduce business operations via presentation components.

## Review gate

- Asset generation run: https://github.com/itshak/ChessCoachPal/actions/runs/46006954074 (success, dependency resolution and raster generation only).
- Semantic contrast unit tests and authenticated shell E2E added; required CI and screenshot inspection must pass on final integrated head.
- Verify existing navigation selectors/onboarding, workplace persistence, account sign-out, theme, locale, push, PWA, and existing parity tests. Manual optical inspection, keyboard/screen-reader checks and Hebrew/Russian stress at actual widths remain required; no claim of acceptance until observed.
- No schema, shared service contract, MCP tools, deploy, merge or archive changes. No new business operation; parity guard remains intact.

## Consolidated adoption
PR #273 adds URL-driven RouteMasterDetail for Home and student profiles, the same MasterDetail for the typed Materials catalog, shared 16px reading prose, and a focused Capture route at /coaching?capture=1. MasterDetail may omit its generic mobile Back control when the record already has a meaningful route link. The desktop inspector can collapse, while mobile explicit selection remains readable. Existing business permissions are unchanged.


## Canonical routing and component reuse (2026-12-30)
The [UI route inventory](UI_ROUTE_INVENTORY.md) is the durable individual page/state coverage ledger; the active [corrective OpenSpec review](../openspec/changes/2026-11-29-rebuild-coach-workspaces-from-first-principles/2026-12-30-complete-product-review.md) records the current slice. It is not sufficient to make every page inherit a new shell. Each route owns its information hierarchy and actual empty/populated/unavailable and edit/confirmation states. Prefer the existing primitives; extend them when the same interaction needs the same treatment in several routes. New page-specific primitives require a documented reason and a route-level usage map, not merely visual difference.

| Design responsibility | Canonical reuse / behavior |
| --- | --- |
| Branding, public/auth/system frame | BrandMark + Wordmark; shared `ccp-public-*`, `ccp-auth-*`, `ccp-system-*` and semantic Graphite/Iris/Champagne tokens. Public follows system theme; authenticated user override remains authoritative. |
| Shell, navigation and page headers | WorkspaceShell mounted once; WorkspaceViews, RouteMasterDetail, FocusedPage and PageHeading for real contexts. Do not add duplicate page title/empty inspector; semantic h1 remains. |
| Actions | Shared Button / ArkButton and existing CTA/quiet actions; recognizable LibraryIcon, localized accessible name, visible keyboard focus; 44px minimum touch target. Destructive and externally consequential actions use the established review/confirmation components. |
| Fields and forms | ArkInput/ArkSelect/checkbox/radio/field foundations, labeled native inputs where appropriate, persistent labels, real validation/errors, in-place edits or focused multi-step workflows, no lost drafts or duplicate submit. |
| Records, list rows and status | RecordLink/RecordRow, RecordSection, StatusLabel, shared timeline and metric instruments. Use one identity per record, meaningful status; distinguish unknown, unavailable, zero and valid empty. No filler or fake data. |
| Empty states | Compact purpose-specific status with one relevant action when available. Only show confirmed-empty if service coverage proved; incomplete or denied requires separate concise notice. Quiet review categories retain accessible detail on demand without a wall of text. Reuse shared quiet/empty styling, not giant placeholder panels. |
| Dates and work context | DayStamp, shared locale-sensitive Intl formatting and calendar utilities; exact civil-date/zone boundaries. Human timezone display, raw IDs only in contextual metadata when necessary. Context switcher retains real scope and accessible names. |
| Layout, typography and accessibility | Existing logical CSS and semantic theme roles, stable scrollbar geometry, reflow at 320/375/390/430/768 and desktop, 200% text, EN/HE/RTL/RU and light/dark; 44px controls, contrast WCAG AA and visible focus, reduced motion. Real keyboard, native AT and actual screenshot checks are distinct from static axe checks. |

**Review rule:** document the routes/components/states touched and evidence in the inventory. CI checks every actual app page is listed and the existing Ark foundation audit continues. Perform real-entry-point visual/behavioral review on exact source and update the per-route evidence fields; static source checks are not proof of visual completion. Do not remove a business capability or necessary status/warning to make the page shorter.

For scalar settings with explicit review/save, `components/ui/inline-commit-actions.tsx` provides the shared in-place accessible check/cancel actions beside the existing field; no duplicate text buttons or extra form, preserves validity, pending state and existing save service. Calendar and Home use `lib/calendar-display.ts` for compact visible range labels and exact full accessible dates, especially cross-year ranges.
