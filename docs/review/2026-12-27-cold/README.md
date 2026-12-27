# Opening a student from the directory

On an optimized local build, sign in to a disposable teacher account, open Students, then select Maya Green. Compare the [old first click](before.png) at 5a648bfb with the [new first click](first.png), [editable profile](editable.png) and [loaded overview](overview.png). The first click uses the authorized directory row. It has no note content or editing capability. The same profile navigation stays in place when the server confirms the learner.

## Measurements

Chromium, 1728 × 989, local Next build, synthetic data on the isolated stack through a tunnel. The directory was already loaded. No deliberate hover delay. A capturing click listener started a performance clock. Each animation frame checked the inspector's exact learner heading and then its enabled name editor. Times are DOM observations in milliseconds, excluding initial sign-in and loading the directory. They do not measure display latency or guarantee a cold cache on repeats.

| Selection | Before, name and edit | Name now | Edit now |
| --- | ---: | ---: | ---: |
| Maya Green | 3381 | 18 | 657 |
| Liam | 2186 | 6 | 567 |
| Daniel Example | 5207 | 6 | 673 |
| Emma | 2706 | 6 | 756 |
| Noah | 1628 | 5 | 661 |
| Liam | 2896 | 5 | 788 |
| Maya Green | 1685 | 5 | 831 |

No sampled frames lost the roster. History loads separately. One additional pass during parallel browser testing took 1030 ms to the editor and 1311 ms to clear the overview loading indicator, measured from before the Playwright click. Network conditions and competing requests affect these results.

## Workflow checks

- The keyboard suite uses authenticated Web sessions and delegated MCP fixtures. It covers focus, Escape, private notes and held profile reads. At 125% text size it captures seven views per locale, including [English desktop](en-overview.png), [Hebrew RTL mobile](he-overview.png) and [Russian narrow mobile](ru-overview.png).
- The fresh coaching journey passed through the calendar Reschedule tab and cancellation. The local browser sweep opened all 13 teacher entry routes without uncaught page errors. This sweep does not time every workflow.
- No production data, candidate schema activation, external provider calls or native screen reader verification. The strict parity and cutover source audits do not establish release readiness.
