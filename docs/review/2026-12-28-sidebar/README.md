# First-click navigation and Home

[Before](before.png) and [after](after.png) show the first Students click on Home. The previous screen stays in place during the read. The selection and progress cue respond immediately. The actual destination replaces the outgoing content when ready. No intermediate template or persistent copy of a teacher's records is created.

Home identifies learners from the owner-scoped recurrence projection where the lesson title is generic. The status stays visible and selecting the row opens the exact calendar occurrence. [English](en.png), [Hebrew](he.png) and [Russian](ru.png) use two distinct synthetic learners. The narrow views use 125% text. The browser test creates schedules through delegated MCP and verifies that viewing them creates no lesson.

## Timing method

Optimized local Mac build, signed Chromium with a disposable database through a loopback tunnel. Each trial navigates to a fresh Home document and clicks the sidebar link without a deliberate hover. Asset caches may be warm. A capture listener samples animation frames from the click until the matching sidebar link is current and the new workspace heading is mounted at its URL without a workspace loading marker. This does not include the time for every deferred panel. Results are individual observations. Compare like columns only.

The dedicated navigation benchmark now records the immediate click in addition to the existing switches with 1500 ms of pointer dwell. Background warming respects reduced-data connections and pauses for active navigation. Previously, the first idle request started after 350 ms with 850 ms between workspaces. The updated schedule starts after 100 ms and spaces requests by 260 ms. Hover and keyboard intent require 80 ms so a quick tap can go straight to navigation.

## Local verification

- The responsive shell and search, desktop rail, calendar view and picker, keyboard switching, delayed responses, mobile journal navigation and learner prefetch ran against synthetic records. The cold date picker test passed three consecutive times after the Escape fix, including both immediate dismissal and dismissal while focused inside the date input.
- The 13 workspace routes were checked at desktop, tablet and phone widths in English, Hebrew and Russian with light and dark themes. The first locale capture was interrupted by a local server rebuild. The full 195-image locale and light-mode pass subsequently completed on one build. These are layout and navigation checks, not exhaustive acceptance of every workflow.
- Native VoiceOver, TalkBack, NVDA and JAWS remain untested. The local build logged a Next.js security advisory. No framework upgrade, schema activation, deployment or production write was performed.

## First click from Home in milliseconds

Baseline f122528f. Final isolated sample a9d79bb4. No intentional hover in either series. The final column allowed 2 seconds on Home before clicking, still with no deliberate hover. The Students sample included an immediate screenshot. The viewport was 1728 × 989.

| Destination | Before, selection and content | After, selection | After, content | After 2 s on Home, content |
| --- | ---: | ---: | ---: | ---: |
| Calendar | 1091 | 5 | 607 | 29 |
| Students | 839 | 6 | 515 | 18 |
| Lessons | 964 | 5 | 545 | 36 |
| Materials | 757 | 5 | 437 | 25 |
| Settings | 772 | 5 | 479 | 20 |

An overlapping 1440 × 900 run with the locale and shell suites on d92d23db recorded 4–6 ms for selection and 724–1263 ms for content. The connection and competing work matter. These numbers do not establish a guaranteed cold-load speed or isolate the contribution of each change.
