# 2026-12-30 owner mobile review — complete product correction

Exact published baseline `e0411611cfe58a7b237afffa68eefaf6578af694` (0.4.0-rc.2). The owner rejected the actual Russian mobile Home and public/auth experience. The prior screenshot dossier was supplemental and omitted public pages in its current 13-teacher-route workflow, narrow RU mobile, several deep detail states and broader empty-state profiles. Passing those screenshots never meant every screen was complete. No actual private account screenshot is stored in this repository.

## Route and state ledger

The durable canonical individual coverage table and per-route evidence are now in [UI_ROUTE_INVENTORY.md](../../../docs/UI_ROUTE_INVENTORY.md). This milestone ledger records the current correction only; update the canonical JSON and regenerate its table for every route/state acceptance or new page.

| Route or state | Actual source audit / correction in this slice | Remaining acceptance |
|---|---|---|
| `/` | Real 390px production Chromium baseline 1560px page height, text-heavy hero/large decorative mark. Compact typography, one strong CTA, chess illustration explicitly decorative, feature icons and concise localized benefit copy; license notice retained in footer. | Inspect actual candidate screenshots, not illustration as app screenshot; verify all widths and system themes. |
| `/login` sign-in/signup/waitlist/forgot/confirmation | Legacy centered account card, repetitive branding and links. Shared header, premium form spacing, larger controls, actual mode and accessible errors; preserve existing verification/credentials/deployment gates. | Hosted signup/access-code/confirmation states and actual sign-in keyboard/touch, no real mail. |
| `/reset-password` | Legacy shared card, placeholder-only input labels. New shared visual frame and permanent labels/autocomplete. | Expired/active synthetic recovery, no real account change. |
| `/hosting`, `/try` | Old text-led isolated pages. Shared public document and CTA styling, no invented hosting/pricing. | Visual and link check. |
| `/privacy`, `/terms` | Existing hosted-only route guards; public document shared typography/header. No substantive legal edits. | Hosted synthetic rendering specifically required. |
| `/offline`, `/not-found`, root/error | Honest minimal offline treatment preserved (inline cache independent), error/not-found use shared product panel. | Verify actual offline service worker, retry, error and 404; no hidden protected data. |
| `/portal/[token]` | Existing token-specific scope preserved; common readable public panel/layout style. | Real synthetic grant/expired/revoked and locale case review. |
| `/design-lab` | Gated historical design reference; intentionally not production acceptance nor public demo. | Guard test; no activation. |
| `/dashboard` | Real owner screenshot showed raw zone, date range with two full years and verbose next-unknown. A verified seven-day empty window now gets direct Add lesson (read-only query opens composer); any missing date, cursor or blocked projection remains incomplete, recent/attention quiet state compact and full detailed reviews retained. Zone displayed localized UTC offset, exact IANA metadata accessible; no global absence claim. | Actual blank Russian and populated Home visual comparison, direct composer test, signed parity. |
| `/schedule` | Existing dedicated Calendar, slots/makeup views; add navigation parameter initializes existing composer, no duplicate workflow or write. Header/tap consistency. | Week/day/month, touch/keyboard, populated and empty; exact civil-time/week and disclosure parity. |
| `/students`, `/students/[id]` | Existing searchable roster/record, profile instruments, separate history/rating/financial views; action hit target and mobile shell common. Do not regress prior focus semantics. | All deep views and empty/archived/foreign, actual screenshot review. |
| `/coaching`, `/coaching/lessons/[id]` and capture | Existing reviewed capture/record detail and separate workspace tabs, not rewritten merely because old code remains. | Actual busy/empty/cancel/combined lesson and continuity review. |
| `/learning` and direct homework/source views | Existing collection/board and separate source/assignment views; no new provider interaction. | Real board, source and empty state review, accessible keyboard. |
| `/contacts`, `/events`, `/events/new`, `/events/[id]` | Existing directory/events rows and dedicated focused creation/detail. Secondary page controls, consistent headings, tap targets and back actions. | Real populated, empty, validation, RTL and narrow detail views. |
| `/billing`, `/billing/[id]` | Existing invoice/ledger sections; secondary instrument styling and back action, no finance changes. | Posted, partial, paid, failed/empty visual and signed finance. |
| `/reports` | Existing report request/publish surface; secondary focused layout, no report generation without approval. | Real typed report preview, protected/empty/validation visual. |
| `/settings`, `/account`, `/ai-connections`, `/help` | Context category/view separation preserved; common compact shell, secondary heading/control styling; remove obsolete internal release instructions from user help. | Real security/provider/locale and category selection, empty connections, accessibility. |

## Guardrails and evidence

No schema, migration, business contract, security model, product version, entitlement, provider, or production deployment change. Strict original OpenSpec and parity gates remain. Public browser baseline screenshots are private scratch; no screenshots with actual account data are committed. Actual browser candidate test matrix now adds mobile RU dark 390, EN light320, HE light375, RU light430, HE dark768 to existing desktop/tablet cases. Public anonymous capture covers public/recovery routes, locale, narrow reflow and actual axe diagnostics for landing/login. The entirety of the old 28-route inventory remains acceptance scope; this source slice is not a claim of final all-screen visual acceptance. Inspect actual PNGs before considering release. Real iOS/macOS VoiceOver and Windows AT actual device acceptance remains separate and cannot be manufactured from axe output.

### Shared secondary workflow refinements (source 347c3130)

- Home and Events now reuse a compact verified-empty state. Events distinguishes query failure from a genuinely empty list, and editor audience reads fail closed instead of substituting empty participant/workplace lists.
- Billing uses the same Ark RecordDialog, keyboard close and focus restoration as other record editors. Payment settings retains opaque credentials and existing authenticated save path, with dirty discard confirmation and busy guard; export has an accessible icon-only secondary action. No schema, finance semantics or MCP permissions changed.
- Help displays compact link rows without duplicating action prose. Preserve all instructions, destination links and accessible action names.
- Actual route inventory marks Events/Help source redesign pending visual, not verified; event editors and financial ledger remain partial. Exact current CI must verify all dimensions. Earlier navigation run 52735870362 candidate never reached measurement: Supabase inbucket host port 54324 already in use. No performance waiver or claim.

### Further owned screens and shared primitives (source 79edd18e)

- Public landing, Try, Hosting and legal documents use the same compact public header, readable document shell, language controls and responsive cards. Legal copy and deployment gate unchanged.
- Report form uses an intrinsic shared field grid and a single heading. Old output must not remain exportable after date changes; stale asynchronous results are discarded on scope change.
- Family portal actions now have large touch targets and compact empty states. A failed/invalid RSVP can no longer display the requested answer as acknowledged. Existing capability scope, revoke rules and write endpoint are unchanged.
- Contacts/Payers distinguish verified-empty from unavailable even after an unrelated editor message resets. Compact mode controls, existing identity safeguards and dialogs retained.
- Shared view navigation supplies a discoverable overflow menu on narrow layouts while preserving original fragment and keyboard behavior. The visual workflow tests actual account menu selection and records additional Russian mobile and Hebrew RTL deep views.
- Event editor uses the exact teacher display timezone, shared IANA wall-time resolver, rejects new ambiguous/nonexistent local times, preserves existing unchanged instants (including seconds and both prior fold occurrences), and renders a human-readable zone. Local independent actual-source TypeScript probe 10 assertions passed. Hosted real signed UTC-browser/Israel-teacher and DST tests are mandatory; local Vitest process SIGILL is an execution limitation, not a passed gate.
- Current inventory: 17 redesigned pending visual, 10 partial, 1 intentionally gated, none verified. No release or deployment.

### Remaining route-specific source improvements (source af4606c5)

The existing student directory/detail, lesson register/detail and Calendar were already deliberately composed, not bare legacy pages. Actual reviewed RU mobile screenshots confirmed their prior strong layouts; this revision improves their scoped empty states, date announcements, mobile menu discoverability, deep mobile coverage and timezone presentation without replacing the domain workflow. Learning empty current-view action never implies the entire library is empty. Account scalar buttons appear only during editing. Settings uses compact intrinsic form fields and accurate visibility hints in all three locales. Invoice list/detail keeps every original posted/proposed/outstanding monetary fact, localizes display and confirms the same minor-unit payload; the finance ledger fails closed on an unavailable initial or refreshed read, retaining explicit read-only retry and audited idempotent actions.

All 27 non-gated actual page routes now have a route-specific redesign source checkpoint (not visual verification). The 28th design-lab remains intentionally gated. Nested deep and populated/empty/error/permission states, real device AT, exact source candidate automated qualification and owner signoff are still required before release. No production or schema change.

### Prior-candidate targeted gate disposition

Run 52737865292 job 163223560130 on 3969d99c executed 175 real browser cases: 174 passed, one Calendar-context test expected the pre-redesign full date range as visible text (Dec 27, 2026 – Jan 2, 2027). The current compact display intentionally keeps years in the full accessible name and title. Test-only revision 84e322c7 independently verifies exact visible compact text, exact complete accessible name/title (both years), and preserves existing actual date markers, venue, snapshot and browser/MCP assertions. Final source gate must pass; no exception or production authorization.

Prior 3969d99c terminal receipts: full disposable regression job 163223560689 (528 passed, 10 skipped, one same compact Calendar assertion); E2E job 163223544352 (527 passed, 10 skipped, Calendar plus initial Payment settings Escape failure). The same credential workflow passed in full disposable regression, confirming the initial focus/readiness race was not an authorization or schema error. Runtime correction b780c2bd mounts the deep-linked payment dialog only after client hydration, sets deliberate focus inside the labeled dialog, preserves dirty/busy safeguards and returns focus to its trigger. The signed browser test requires initial focus, Escape and reopen focus, and unchanged original policy. No weakening, no deployment.

### 106b2 qualification findings, not a release waiver

Hosted E2E 52745662934 and full successor 52745662912 encountered four assertions: two intended validation alerts collided with Next's route-announcer locator, one history test expected literal UTC rather than the visible human GMT offset with preserved UTC title, and one business-settings test expected superseded verbose privacy copy. Exact scoped validation text, offset/title, all three current localized no-portal-publication facts and existing signed operations remain required; these assertions are corrected in test-only 27e7a382. Previous Calendar and payment Escape issues no longer failed.

Visual artifact 18239762373 contained 189 populated and 18 empty rows, all ready and zero horizontal overflow, but 9+2 uncaught browser errors remain a blocking condition. The prior test only retained error counts; stage and sanitized error signature/stack diagnostics are now retained without ignoring failures, and bounded diagnostic run 52750556997 is independent of the PR gate.

Independent actual screenshot/manifest review also proved 23 hardcoded student/lesson deep captures were localized 404s, not detail pages; those rows cannot support acceptance. Owned historical PostgreSQL UUID read compatibility has been restored for students and enabled read-only for lesson history without broadening mutating API validation or tenant checks. Final visual qualification provisions actual signed RFC-valid student, lesson, event, invoice and scoped guest fixtures using existing synthetic helpers, asserts exact route identity/heading, and verifies historical owned read-only lesson, foreign/malformed denial and no ungranted finance/notes on guest views. No actual personal data or production writes.
