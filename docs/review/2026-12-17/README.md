# Lesson calendar and workspace controls

Playwright Chromium captured the authenticated app on the Mac with a synthetic teacher, the same four-learner group, a December 11 previous lesson and December 18 upcoming lesson. The database was an isolated baseline on aiserver. The Next.js development badge is visible in development captures.

| View | Before | After |
| --- | --- | --- |
| Desktop planner | [1728 px](top-before-1728.png) | [1728 px](top-after-1728.png) |
| Phone planner | [390 px](top-before-390.png) | [390 px](top-after-390.png) |
| Phone notifications | [320 px](top-before-320-bell.png) | [320 px](top-after-320-bell.png) |

The previous lesson tile shows the localized month, day and weekday and exposes the full date including year. Its enclosing link opens the exact previous lesson. The active workplace retains its accessible label and only shows the icon and workplace name. Search preserves Ctrl/Cmd+K and Escape restoration.

The bell opens the unread subset of the latest 30 notifications. The clock button switches to recently read items. Reading does not delete anything. The two inbox images illustrate the old recent list and new caught-up state. Isolated signed browser tests exercised a failed write, retry, read timestamp replay, mark all, independent MCP readback, history, Escape and reopen. No live provider deliveries, native assistive technology or physical mobile keyboards were tested.

## Desktop navigation

The same signed-in synthetic planner at 1728 × 989 is shown [before](rail-before.png), [expanded](rail-expanded.png) and [compact](rail-compact.png). The workspace retains its content while the rail moves from 224 to 80 CSS pixels. The preference stays in this browser for the signed-in teacher. Reports is available via More or page search. Capture opens the existing capture workspace.

Chromium checks covered the six primary links and Capture, keyboard activation, focus and tooltip labels, arrow navigation, reload persistence, Escape from More, reduced motion, and enlarged Hebrew and Russian labels. Phone navigation retains five tabs. These are browser checks with disposable data, without native screen readers.
