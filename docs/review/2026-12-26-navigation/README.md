# Teacher workspace review · 26 December 2026

Signed-in Chromium on the local optimized application with disposable data. Desktop pairs at 1728 × 989 are from the same synthetic account. Dates, counts and test records can change between visits. The small captures use 125% text with a reserved scrollbar gutter. Account and business information is synthetic.

| Workspace | Original | Updated | Enlarged |
| --- | --- | --- | --- |
| Home | [Before](before-dashboard.png) | [After](after-dashboard.png) | [320 px](small-dashboard.png) |
| Calendar | [Before](before-schedule.png) | [After](after-schedule.png) | [320 px](small-schedule.png) |
| Settings | [Before](before-settings.png) | [After](after-settings.png) | [320 px](small-settings.png) |
| Contacts | [Before](before-contacts.png) | [After](after-contacts.png) | [320 px](small-contacts.png) |
| Reports | [Before](before-reports.png) | [After](after-reports.png) | [320 px](small-reports.png) |
| Events | [Before](before-events.png) | [After](after-events.png) | [320 px](small-events.png) |
| Billing | [Before](before-billing.png) | [After](after-billing.png) | [320 px](small-billing.png) |
| Account | [Before](before-account.png) | [After](after-account.png) | [320 px](small-account.png) |
| Help | [Before](before-help.png) | [After](after-help.png) | [320 px](small-help.png) |

## Workflow checks

- Open a learner and move between roster entries. A slow response keeps the old title and selected row together. The pending row shows progress. Test coverage includes a held response, returning to the learner, arrow navigation, Escape, focus restoration and competing MCP edits to private notes.
- From Settings, open Calendar. Even with its response deliberately held, the settings field remains visible. Enter on the date range opens the picker, Escape returns to the trigger and submitting a date changes the displayed week. Compare [390](week-390.png), [1024](week-1024.png) and [1440](week-1440.png). Projections still require explicit booking.
- Signed browser and delegated MCP checks included the daily queue, calendar workplace boundaries and creation, original report scope and explicit All, contact search with duplicate names and foreign ownership, contact editing, and a reviewed private invoice draft. The final Calendar spacing change was checked visually after these tests.
- The mobile language sweep used an isolated teacher, 390 px, 125% text, three locales and 13 destinations. Samples include [Hebrew settings](he-settings.png), [Hebrew contacts](he-contacts.png), [Russian reports](ru-reports.png) and [Russian account](ru-account.png). The locale sweep preceded the final Calendar styling. A separate English layout sweep covered 320, 390 and 1440 px, with the final Calendar also checked at 1024 px.
- These are browser checks. VoiceOver, NVDA, JAWS, braille hardware, physical phones and real external MCP clients remain untested. No payment was made, invoice sent, provider written to, schema activated or live environment touched.

## Timing method

All data below is synthetic. These are single local samples, sensitive to network round trips to the disposable backend, machine load and cache age. The first pass has no intentional hover delay, but idle warming can already have started. The second pass gives each destination 1500 ms of pointer intent before clicking. The timing includes browser automation, reaching the URL, a visible page heading and settling visible workspace loaders. Document loads and field interactions are outside this measure.

Student measurements alternate two existing learners. Each window starts immediately before click and ends at the new student heading. The two middle switches allow 1000 ms of hover time. The final two repeat the same targets with no extra wait. The directory is observed on animation frames. The server-component request count includes adjacent reads that overlap the sample.

| Measurement | Earlier build | Final build |
| --- | ---: | ---: |
| Median of 13 first switches | 964 ms | 844 ms |
| Median of 13 repeat switches after pointer intent | 44 ms | 41 ms |
| First switches with visible page placeholders | 12 of 13 | 0 of 13 |
| Student switches with a missing roster | 6 of 6 | 0 of 6 |
| Last four student switches | 1300–1317 ms | 33–50 ms |

[Raw workspace samples](switches.csv) · [Raw student samples](learners.csv)

The earlier cross-workspace run was captured after the student-specific fix but before removing the teacher-level loading boundary. The student baseline predates both changes. The final workspace check also counted frames missing the main heading. Zero placeholder frames does not guarantee a frame-perfect transition inside every widget. Separate concurrent runs are included for comparison.

**Remaining latency.** The final first two student clicks took 2808 and 5825 ms. During that run, health checks from the Mac through the disposable fixture tunnel took 432–571 ms, compared with about 1 ms from the fixture host. Network conditions changed during this session. The measurements do not isolate backend processing or establish production latency. On the final second pass, Calendar took 191 ms and Lessons took 520 ms after the intent window. The other eleven destinations took 34–49 ms. No private records went into persistent browser storage. Switching windows after an external edit refreshes route data after three seconds away, subject to draft protection. Focused tabs can still see short-lived stale snapshots.
