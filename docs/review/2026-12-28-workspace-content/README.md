# Calendar selection and first-click records

## Calendar

[Before](date-before.png) and [after](date-after.png) show the same synthetic deep link. The route is anchored on December 31 with Noah's December 30 lesson open. Previously the date rail highlighted today and switching to Day opened the 31st. Selecting lessons on the 29th and 30th now moves the solid highlight to their local date. Day opens the 30th. A dot identifies today in the schedule timezone. Only the inspected lesson gets the selection outline. The next lesson keeps a tint.

## First click

The authenticated Home document can supply up to nine active learner identities, ten upcoming calendar entries, ten lesson links and nine active material summaries. The material read uses the owner-scoped library service, streams separately and never requests PGN. Calendar reuses its active scoped roster and actual lessons. Lessons can supply upcoming scheduled records to Calendar. Settings links lead to existing sections. No new persistent client or server record cache is used.

These links are available while the route is in flight. They are a subset of the destination. Filters, complete lists and edit forms wait for the destination. Where a screen lacks matching data, the existing workspace remains available. No placeholders stand in for unverified records.

The browser test provisions synthetic data through delegated MCP, stalls all five primary workspace URLs, verifies the specific record links, then uses Enter to reach the student editor. The selected profile must match the delegated identity after the network is released. The calendar test checks a deep link and a second lesson with a different local date and switches to Day. Chromium checks do not cover native VoiceOver, NVDA, JAWS or TalkBack.

[Calendar](agenda.png) and [Lessons](lessons.png) show a populated local teacher. [Students](roster.png) and [Materials](library.png) show the isolated fixture while all five destination responses are held. Additional stalled checks verified Calendar to Students and Lessons to Calendar.

## No-hover measurements

Local optimized build 11ab60ca, signed Chromium, disposable fixtures. A concurrent browser suite exercised Calendar and other navigation during this single run. Each row begins from a new Home document. The first action and first record are sampled on animation frames following the click. The route milestone requires its own URL and heading with the workspace loading marker absent. Deferred widgets may still be loading.

| Route | First action, ms | First record, ms | Route, ms |
| --- | ---: | ---: | ---: |
| Calendar | 10 | 10 | 860 |
| Students | 7 | 7 | 727 |
| Lessons | 10 | 10 | 713 |
| Materials | 5 | No row measured in this seed | 532 |
| Settings | 5 | Section links only | 483 |

These local samples do not guarantee identical results at other load levels. The isolated material test independently checked an actual puzzle link before allowing the Materials request to complete.
