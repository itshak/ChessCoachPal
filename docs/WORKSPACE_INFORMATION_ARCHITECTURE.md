# Product-wide navigation and coaching insights — review proposal

Owner direction (2026-12-13): simplify the entire application structure, use
one-word (at most two short words) navigation labels in every supported
language, never wrap a navigation label, give destinations distinct meaningful
icons, and make everyday coaching administration enjoyable. Add nonfinancial
coaching statistics. This is a product/UX proposal for screenshot-based review,
not approval to delete data, remove canonical capabilities, alter entitlements,
change routes/contracts blindly or deploy an unreviewed redesign.

## Proposed top-level information architecture

Start the reviewer exploration with six daily destinations. Keep the existing
shell, approved branding, Ark UI and shared visual tokens. Validate alternative
structures with actual browser screenshots and owner feedback before selecting.

| Destination | EN | RU | HE | Proposed distinct icon | Existing route / intent |
|---|---|---|---|---|---|
| Overview | Home | Главная | בית | house | /dashboard — next lesson, day, exceptions |
| Schedule | Calendar | Календарь | יומן | calendar-days | /schedule — upcoming, recurring, makeup |
| Learners | Students | Ученики | תלמידים | users-round | /students — roster, profiles, progress |
| Register | Lessons | Уроки | שיעורים | notebook-pen | /coaching — lesson records, capture, completion |
| Library | Materials | Материалы | חומרים | library-big | /learning — organized material library and teaching evidence |
| Insights | Stats | Статистика | סטטיסטיקה | chart-no-axes-combined | Proposed new destination — coaching insights |
| Secondary | More | Ещё | עוד | ellipsis | Grouped secondary destinations |

Icon names describe semantic candidates, not a requirement to introduce a new
dependency. Use a coherent single outline family, consistent viewbox, stroke
and optical weight; prefer existing approved SVG infrastructure or a reviewed
small icon set. Distinct icons for Contacts (contact/address book), Events
(trophy or flag), Finance (wallet), Reports (file-text), Settings (sliders),
Connections (plug), Account (user-circle), Help (circle-help). Validate meaning
and accessible name independently of icons. Never use color alone.

Use separate concise navigation translation keys where long page titles are
legitimate; do not globally rename domain terminology. All sidebar, tablet,
mobile, More and search destination labels must fit on one line at supported
widths, with no ellipsis, clipping, font shrinking, overlapping or horizontal
overflow of an individual label. Test actual glyph bounding boxes and line
count in EN/RU/HE, dark/light and responsive sizes including 320/390/800/1024/
1280/1440 CSS px. For the constrained mobile bar, select an explicit small set
of high-value destinations plus More; validate a reachable capture action and
accessibility at browser zoom. Do not cram six desktop destinations into five
small mobile slots. Keep semantic names, RTL order, keyboard navigation, focus,
active state, at least 44px interaction targets and command search.

## Information architecture and progressive disclosure

- Home is an actionable overview, not a navigation directory or financial report.
- Calendar owns planning; Lessons owns what happened and recording. Make the
  path from calendar or student to exact lesson and back effortless.
- Materials owns the library, preparation and content; student-specific
  assignments and evidence also belong in context.
- Contacts accessible in student relationships and via More; workplace and
  group management accessible where those records are used. Settings should be
  grouped by purpose and accessible in More/account or direct contextual edit.
- Finance/Billing (invoices, obligations, receipts, payment configuration) and
  formal Reports (generation/export, professional reporting) remain easily
  findable in More, and can be promoted for a professional cohort if observed
  use merits it. Events, connections, data/import, help remain reachable.
  Account/profile/security belongs in account menu. Avoid two indistinguishable
  entries leading to the same operation.
- Explore a single contextual or global + create entry for common tasks; keep
  appropriate confirmation, scope and draft protections. Do not create a
  parallel business workflow.
- Audit each current route, section, dialog, existing deep link, search term
  and canonical operation. Record proposed move, discoverability and reason;
  maintain existing links/semantics or explicit reviewed navigation mapping.
  Reducing surface area is encouraged. Actual removal or consolidation of
  functionality requires explicit owner approval, OpenSpec impact assessment
  and matching website/MCP parity, retention and permission changes as needed.
  Do not delete records or hide necessary safety/financial controls to meet
  a simplicity target. Preserve access to advanced operations.

## Stats — a positive coaching feedback loop

Design a dedicated read-only coaching insights workspace, clearly distinct
from formal Reports and financial operations. Start with one time-range
selector and inherited workplace scope; drill into the actual records behind
each number. Default to a useful period (e.g. current month, compare prior
equivalent period) and design empty/partial data states honestly.

Proposed first slice, subject to source audit and scope:
- Teaching activity: completed/evidenced lessons and actual teaching time,
  active learners taught, weekly/monthly rhythm. Scheduled/booked and delivered
  are separate; no inference from calendar entries or cancelled lessons.
- Learners: new/active/archived as distinct measures, attendance/engagement
  when evidenced, cohort retention only with a defined denominator and
  enrollment history, rating/progress trends per provider/time control
  separately. Distinguish no data from zero. Do not rank children.
- Materials: items taught, coverage by topic/type, reuse and learning evidence
  (assigned/taught/completed separated), collection activity and most-used
  materials with record drill-through. Deduplicate placements of the same
  canonical item and count evidence, not inferred mastery.
- Optional second slice: workload by workplace/lesson type; personal goals and
  milestones that celebrate actual coaching work (e.g. 100th evidenced lesson).
  Financial insights may link to Finance/Reports; never let money dominate
  Stats. Do not merge different currencies without explicit valid conversion.

The intended delight comes from seeing progress, a satisfying organized
library, meaningful milestones, subtle feedback and excellent interactions.
No artificial engagement streaks, manipulative notifications, leaderboards
of minors, invented student improvement or rewards for inflated lesson counts.
Any animation must be restrained and honor reduced motion. Avoid dashboards
of arbitrary vanity metrics or overwhelming cards. Prefer a few meaningful
metrics, a readable trend, and useful drill-downs; every metric must answer a
coach question and show a clear scope/period.

Before implementing analytics, inventory existing canonical dashboard, lesson
history, student progress, ratings, material evidence and report services.
Define each metric's exact source, time boundaries/timezone, workplace scope,
denominator, deduplication, coverage and treatment of missing/voided evidence.
Do not derive aggregate totals from truncated lists. Reuse canonical
owner-scoped bounded services; introduce a typed shared service and MCP read
tool only when needed, with same-PR parity registry, authenticated E2E and
tenant isolation. No schema change or provider calls without separate review.
Preserve plan entitlements and privacy; use synthetic fixtures for screenshots.
Performance acceptance includes prefetch, instant revisit, no full-page
skeleton for warm routes, and safe invalidation after writes/identity/scope.

## Review deliverables

Show before/after whole-shell screenshots plus compact sidebar/mobile/More
and search screenshots in every locale. Supply route-to-intent map, nav labels
and icon inventory, accessibility and single-line assertions, all advanced
destination reachability and actual no-hover navigation measurements. For Stats
show empty, realistic populated and partial-data states with definitions and
independent source/read-back checks. Maintain a per-screen/operation ledger.
Agree on the information architecture before broad implementation; get explicit
approval for removals and actual visual acceptance before release.
