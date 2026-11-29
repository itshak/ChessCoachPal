# Acceptance — source plus actual live operational evidence

Record exact source/merge tree, image/runtime versions, test fixture, result, scope and sanitized evidence. All existing required checks remain mandatory.

| Case | Required evidence |
| --- | --- |
| Runtime | Independently runnable Web and MCP; Bun-first compatibility and benchmark report, pinned selected runtime, Node fallback reason if any; no React/Next runtime in MCP, no duplicate registry/domain code. |
| Parity | Signed website↔delegated MCP read/write student, lesson preview/commit, attendance, materials, finance and scoped reports; same typed schemas/results/persistence, retry, denied readonly/revoked/foreign/stale operations; no lost functionality. |
| Transport | Existing protocol, initialize/list/call/ping, payload/content-type/origin denial, safe errors/headers, GET/DELETE, both metadata routes and direct path routing with Web down. |
| OAuth | Registration, secure login/consent approve/deny, PKCE/state/CSRF/exact redirect/resource/audience, locale/cookie chunk/refresh, token exchange/rotation/revoke/expiry; no token leak or broad cookies. If new origin, test clean reauthorization. |
| Web outage | Rehearsal stop and independent redeploy Web; authorized MCP read, reviewed lesson write/read-back/replay and token refresh succeed; MCP/DB container IDs/start times unchanged. Bounded live verification as authorized, no real owner mutations. |
| MCP outage | Stop/redeploy MCP; ordinary signed web read/write persists; Web and DB unchanged. Rehearsal and bounded live verification. |
| Infrastructure | Same volume identities/data/config/Storage/auth/keys, exactly one writer, identical schema lock/SQL/manifest, no reset/migration; fresh disposable Compose and restore; all six auth templates accessible with both apps down; no real emails/provider activation. |
| Release selection | Web-only→Web, MCP-only→MCP, shared dependencies→affected both, docs-only→none, infra→explicit approval; compare actual deployed SHAs, reject invalid tag/SHA/resource, no false version claims. |
| Build/private repo | Server-local exact build default; restricted private Git auth and release lookup verified without visibility change; no required registry/GitHub builds; capacity/log/secret checks. |
| Rollback | Mixed compatible N/N-1 both directions; incompatible contract coordinated order; unhealthy candidate fail-safe, independent rollback/return without schema downgrade. |
| Live resources | Actual separate Coolify resources and direct HTTPS, verified exact image/SHA and runtime, health, TLS, private network and no unauthorized ports, data preservation, tested independence/rollback; evidence and usable endpoints. |
| GUI parallelism | No page/design rewrite/mass move, coordinated shared files, combined merge-tree check, no unaccepted GUI release. |
| Regression | Exact typecheck/lint, strict OpenSpec/parity/schema inventory/pre1 audit, unit, signed E2E, security, Docker/Compose/restore all required checks green, no bypass. |
| Completion | Source/live evidence, actual manifest and updated runbook, no routine owner setup left, real native-client acceptance separately reported if unavailable. |

Single-host separation is not HA or guarantee of zero downtime. Infrastructure ownership transfer may require bounded outage. Synthetic tests alone cannot prove live routing or deployment separation. Do not archive an unmet criterion.
