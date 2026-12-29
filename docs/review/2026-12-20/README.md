# Material previews and dated lists

In the [previous overview](../2026-12-18/usage-closed.png), the counters were static. Open [Students](material-students.png) for each learner’s most recent recorded use, or [Lessons](material-lessons.png) for distinct linked sessions. Each row opens the corresponding record. A lesson uses its actual start when available and its scheduled start otherwise, in the lesson timezone. In this synthetic fixture the evidence date differs from the lesson date. Both screenshots retain 3. Bb5. Back and Escape restore focus to the invoking counter.

## Local timing observations

Playwright Chromium on the Mac at 1728 × 989 with a loopback connection to disposable Supabase. One observation per cell, in milliseconds. This development build includes network and rendering variability. Times run from the click to the corresponding preview heading or directory row becoming visible. The separate activity and placement requests can finish later.

| Action | Before | After |
| --- | ---: | ---: |
| Open the directory from a fresh document | 2233 | 1957 |
| First game, immediate click | 827 | 812 |
| First puzzle, immediate click | 826 | 1319 |
| Reopen game | 817 | 73 |
| Reopen puzzle | 820 | 68 |
| Enter Endgames | 839 | 843 |
| Back to root | 846 | 51 |
| Reopen Endgames | 848 | 64 |

The return visits issued zero Materials requests. In a separate run allowing 1.5 seconds to browse before selecting the game and 1.2 seconds of hover before opening Endgames, click times were 93 and 72 ms respectively. These are warmed timings. Cold reads remain network-dependent.

The first directory page comes from the existing owner-scoped reads during server rendering. The mounted catalog shares a bounded, 30-second memory cache for repeated reads. Scope changes replace the catalog. Successful library changes and returning after at least three seconds away invalidate cached results. No database schema change or persistent browser storage was added.

Local checks covered request reuse, cache expiry, retry after failure, cross-owner denial, Web and delegated MCP readback, folder changes, keyboard focus and board position. Native assistive technology and physical phone keyboards were not exercised.
