# Navigation performance: cache first, fresh canonical data

## Baseline observed 2026-12-13
From the production hosting server, three unauthenticated requests per route:
median TTFB landing 64 ms, login 54 ms, dashboard redirect 31 ms, students redirect 23 ms, schedule redirect 30 ms. Redirects do not measure teacher page rendering. Authenticated production timings have not been obtained; do not label these results as page load times.

## Implementation and safety
- Full Next.js client-router prefetch for main teacher destinations on pointer/focus intent; the three core destinations warm in staggered idle work. Respect Save-Data and slow connections; no speculative detail-ID enumeration.
- A 30-second static-segment cache target for fully prefetched routes (Next.js 16.4.1 experimental staleTimes setting, subject to framework regression testing); dynamic staleTime stays zero. This is authenticated tab memory, not a shared server or persistent browser cache.
- Sign-out/identity changes hard-navigate; workplace changes continue to refresh the route. Returning to the tab after 3 seconds away requests fresh data unless a lesson draft is active. Existing mutation validation and refreshes remain authoritative. An external MCP write while the tab remains focused can leave a short-lived stale snapshot; this is a known limitation, not a claim of real-time invalidation.
- React cache is confined to one server render for verified auth and workplace context. RLS, API/MCP reads and commit guards are unchanged.
- Independent calendar, roster and dashboard operations overlap. Contacts, materials and the default coaching history initialize from bounded canonical server reads rather than empty lists. Fresh initial data avoids some redundant requests; older prefetched data can revalidate.
- Route-specific stable loading shells for 13 workspaces; detail routes reuse their parent shell. Client-only filters and deep detail reads are not globally cached.

## Evidence and acceptance
The Navigation performance workflow builds the baseline and candidate on separate equivalent hosted runners with disposable local Supabase fixtures. Three samples per route; document load to content ready, first/repeat client switch after identical 1.5s hover opportunity, visible loading-frame duration, total measured layout movement and RSC request count. Reports are synthetic, not production or real mobile latency. Full cold and warm authenticated measurements remain pending until workflow completion. Target repeat switch <200ms, first switch <800ms under the controlled test profile, no full-route placeholder on a genuinely warmed route; compare medians, investigate outliers before enforcing timing thresholds. Also require existing browser/MCP parity and tenant-isolation tests before release.
