# Calendar and workspace navigation

Optimized local application with synthetic teacher records. Screenshots compare PR head 90d347f0 with this change.

| View | Before | After |
| --- | --- | --- |
| Week | [Desktop](before-1728-schedule.png) | [Desktop](after-1728-schedule.png) |
| Agenda | [Desktop](before-1728-schedule-agenda.png) | [Desktop](after-1728-schedule-agenda.png) |
| Month | [Desktop](before-1440-schedule-month.png) | [Desktop](after-1440-schedule-month.png) |
| Automatic | [Phone](before-390-schedule.png) | [Phone](after-390-schedule.png) |

## Interaction checks

- Open Calendar and use the date picker with Enter and Escape. Switch to Agenda while the network response is held. The existing week can be rearranged immediately. A different range requires its own server read.
- Two stacked recurrences, 125% text, [English](en-rail.png), [Hebrew RTL](he-rail.png), [Russian](ru-rail.png). Check full-height dates, single-line times and labeled icon buttons. The delegated sessions list stays empty after viewing. Explicit booking requires confirmation and the resulting session is checked via MCP for the correct source series and participants.
- Automatic, Agenda and Month had no document overflow at 1728, 1440, 1024, 390 and 320 CSS pixels. The narrowest viewport used 125% text.
- The Materials tab-order test now verifies the streamed rows are visible and the first row has focus before pressing Tab. Three consecutive local passes after three failures. Native VoiceOver, TalkBack and NVDA were not run.

## Local navigation results

One signed-in Chromium pass per column, milliseconds, using a disposable database through a tunnel. Full document navigation starts before page.goto and ends after DOMContentLoaded, the main heading appears and the workspace loading marker is gone. The browser may reuse static assets. Click measurements start before the Playwright click and end at the new URL, heading and cleared loading marker. Rows are in click order from Home. The menu was opened where needed. No deliberate hover delay. Background warming was enabled, so later clicks may be cache hits. Zero sampled missing-heading or loading-shell frames during switches. These checks do not measure every widget or guarantee cold-start latency.

| Route | Document | Switch |
| --- | ---: | ---: |
| /contacts | 698 | 478 |
| /billing | 684 | 608 |
| /account | 685 | 582 |
| /settings | 697 | 565 |
| /events | 704 | 449 |
| /reports | 383 | 45 |
| /ai-connections | 387 | 517 |
| /help | 377 | 519 |
| /schedule | 767 | 41 |
| /students | 695 | 48 |
| /coaching | 750 | 55 |
| /learning | 824 | 41 |
| /dashboard | 747 | 39 |
