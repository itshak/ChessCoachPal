# From lesson to student

Measured in signed Chromium on an optimized local build with synthetic records over a tunnel. Baseline f91bc311. The updated build includes 95754365 and 89a396ba. No production data or schema activation.

Open the week of December 9, select Noah’s private lesson, then select Noah. See the [lesson](lesson.png) and [profile](profile.png). The existing synthetic Noah record shows unavailable evidence. These timings cover the correct editable name, not the availability of historical evidence.

## Clicks with and without a head start

The first series measures from immediately before the Playwright click to the matching profile edit control. Each trial starts from a fresh calendar document. The first trial also takes a screenshot after clicking. Local load and network variation affect individual results.

| Time in open lesson | Before | After |
| --- | ---: | ---: |
| Immediate, with screenshot | [1202 ms](before-click.png) | [1145 ms](after-click.png) |
| 2200 ms | 799 ms | 38 ms |
| 1700 ms | 804 ms | 47 ms |
| Immediate, no screenshot | 1075 ms | 1074 ms |

A second series allowed 2500 ms **on Calendar** before opening the lesson, with no deliberate pause in the panel. A capture listener measured from the student click to the first animation frame with the editable profile name. Five samples were 29, 24, 25, 20 and 23 ms. The matching profile request started 1713–1772 ms before clicking. No additional request for that profile started on click. The client cache is in-memory and scoped to the signed browser. This does not guarantee the same latency on a cold miss.

## Regression checks

- The isolated calendar test blocks further network access to the learner URL after the full route response starts. It requires an editable matching name without another request. Authenticated database reads confirm zero dimensions before and after navigation. Opening Skills initializes the defaults and delegated MCP reads back the count.
- The Lessons keyboard test observes the roster and plan reads on focus and confirms one request each through selection and a return via filtering. The cache belongs to the mounted register, clears on visibility and filter changes and drops failed reads.
- Calendar booking and workplace time-zone replay, held private notes, keyboard switching, localized Student tools and Materials preview passed locally. The calendar workplace test now uses the rendered make-up tab after creation and checks its fragment. The earlier direct fragment visit is still exercised.
- Native screen readers and live providers were not exercised.
