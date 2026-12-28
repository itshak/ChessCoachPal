# From a lesson to a student on the first click

Local optimized Next build on the Mac, signed Chromium, disposable synthetic data, loopback database tunnel. The previous [immediate click](before.png) left the teacher looking at Calendar while the learner loaded. The [updated click](after.png) opens the selected name, lesson time, group roster and profile sections together. The temporary view uses only information from the current screen. No profile, draft or journal is persisted to a second cache.

## Method

From a fresh document for the week of December 9, 2026, open Noah’s lesson and immediately select Noah. A capture listener on the learner click samples animation frames until the matching editable heading appears. The earlier milestone is the first frame containing the matching visible name in the profile heading. Neither milestone measures the time for every journal or assessment panel to finish. The existing Noah example has unavailable historical evidence. See [prior measurements](../2026-12-28-record-navigation/README.md) for the baseline and its different timing boundaries.

## Workflow checks

- Hold every group profile request, press Enter on a learner and switch to another student. Check the heading and Journal target before releasing the requests. Only the last selection may become editable.
- Hold a mobile profile and choose Journal before releasing the network. Verify the section selection, URL, name and actual Journal after release. See [Hebrew, 390 px](he.png) and [Russian, 320 px](ru.png) with 125% root text and reduced motion.
- Block further profile requests after prefetch. Verify the editable name without another request, check that reads do not initialize skills, then open Skills and compare the resulting dimensions with delegated MCP.
- Native VoiceOver, TalkBack, NVDA and JAWS were not exercised. Browser checks use Chromium. No production access, real provider writes, schema activation or deployment.

## Results on 58bede92

| Time allowed on Calendar before opening the lesson | Name visible, ms | Name editable, ms |
| --- | --- | --- |
| No intentional pause | 10, 9, 9 | 408, 620, 465 |
| 2300 ms | 7, 8 | 24, 27 |

All five first sampled frames showed the selected learner. No second profile request started after either warm click. Cold navigation can still overlap a speculative read. The first cold trial captured a screenshot during the transition, the second captured the lesson before the student click and the third ran without screenshots. These are individual synthetic observations, not a service guarantee.

Previous hosted E2E run 52184218672 recorded a Chromium abort while the second profile streamed. The directory test keeps interception installed through both selections and verifies the first response succeeded before releasing it late. The precise reason for the hosted abort remains unconfirmed.

## Other workspaces

One signed, fresh document visit per route at 1728 × 989 on the same build, with two browser suites running concurrently. The browser reused its asset cache. Ready means the workspace heading was visible and no workspace loading marker remained, followed by two animation frames. This does not measure every deferred widget or establish a speedup. No document had horizontal overflow.

| Route | Ready, ms | First byte, ms |
| --- | ---: | ---: |
| /dashboard | 1330 | 720 |
| /schedule | 1198 | 730 |
| /students | 1031 | 660 |
| /coaching | 1133 | 706 |
| /learning | 1265 | 857 |
| /contacts | 973 | 606 |
| /events | 1131 | 765 |
| /reports | 1158 | 811 |
| /billing | 732 | 573 |
| /settings | 1223 | 860 |
| /account | 1115 | 743 |
| /ai-connections | 691 | 609 |
| /help | 797 | 731 |

A separate first-click probe started from a fresh Home document per destination, with no intentional hover interval. One sample each from click to the same ready check gave Calendar 930 ms, Students 972 ms, Lessons 963 ms, Materials 904 ms and Settings 1063 ms. These figures include the server round trip and concurrent local tests. Primary workspace loads still have room for improvement.
