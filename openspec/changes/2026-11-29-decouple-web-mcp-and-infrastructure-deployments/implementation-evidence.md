# Implementation checkpoint — 2026-11-29

Status: source candidate only; **not approved for production deployment or archival**.
Baseline: v0.2.1, commit b08745edf4f2bcfacaa25534cd36f57e23aabaf0.
Work is isolated from GUI PR #280; no schema, data, GUI page or npm lockfile changes.

## Candidate
- Shared Fetch transport and OAuth handlers, Next route wrappers retained pending verified cutover.
- Server-only MCP build rejects Next/React dependencies. Bun 1.4.5 candidate with standard npm lockfile install; Node 24.13.0 used for comparison, not selected as a fallback.
- Standalone health endpoints, bounded request bodies, graceful shutdown and non-root image definition.
- Infrastructure-only Compose requires three explicitly named existing volumes; no routine migration, no default cron, private non-root static Auth templates.
- Pure component plan from each actual deployed SHA; conservative unknown-path handling, explicit infrastructure approval. Existing live release gate is unchanged; this is not yet a deployment automation replacement.

## Evidence
- npm ci and typecheck passed.
- Strict source MCP parity: 301 live tool definitions, 145 complete business endpoints, 62/62 canonical workflows and 93/93 historical checklist; source inventory is not a runtime parity claim.
- MCP parity guard tests, attendance/schema strict checks, schema guard tests, final inventory, pre-v1 audit and release checks passed.
- Original and infrastructure-only Compose preflight passed.
- Changed-source lint passed with one existing warning. Repository-wide lint failed (including a pre-existing GUI purity error and generated output; generated MCP output was moved to the ignored build directory). Full vitest failed with an illegal instruction on the server; cause not established. Exact CI required.
- Bun and Node loaded the same 6.3 MB compiled bundle. Direct smoke verified discovery, path exclusion, HTTP methods, missing-token and foreign-origin rejection, oversized OAuth request, liveness and fail-closed readiness. In-process metadata-only microbenchmark (1,000 timed requests, after 100 warmups): Node p50 0.103 ms, p95 0.152 ms, RSS 154 MiB; Bun p50 0.008 ms, p95 0.023 ms, RSS 138 MiB. This is not signed-operation, end-to-end HTTP or DB performance evidence.
- Built private Auth template image on aiserver; all six files served with read-only root filesystem, dropped capabilities and non-root UID in isolated container.
- Component selection tests passed in synthetic Git repository.
- Read-only production inspection: existing combined v0.2.1 resource healthy, expected three mounted volumes identified, Coolify 4.7.10 / Traefik 3.6, site/API/metadata probes successful. No production resource, route, credentials, volume or data modified.

## Remaining acceptance gates
- Exact CI, full signed Web/MCP/runtime parity, Docker MCP/Web image build, complete restore/rehearsal, actual direct route, independent deployment/outage/rollback, and component manifest/restricted release automation.
- Existing deployment token is scoped to the combined resource; server-list API denied. New-resource authorization must be resolved through supported Coolify operations.
- Host filesystem initially 96% used (about 6 GB free). Capacity for independent builds and safe rollback must be demonstrated; no unrelated cleanup.
- Local encrypted prior recovery artifacts exist, but verified current off-host backup and full isolated recovery acceptance for this change have not been established. Do not use the earlier cutover waiver.
- No live switch until the accepted exact release and recovery gates are satisfied. No global prune, volume deletion, production migration/reset or GUI deployment.

## Additional isolated signed rehearsal
- Actual fresh infrastructure-only Compose boot on aiserver using existing local baseline images, explicitly named disposable volumes and a loopback-only gateway, without Web or MCP.
- Explicit fresh migration completed; Auth gateway healthy.
- Both Node 24.13.0 and Bun 1.4.5 passed the same signed Fetch-handler workflow against this disposable Supabase: browser session sign-in, client registration, consent and foreign-origin rejection, PKCE and wrong-verifier rejection, replay rejection, 301-tool listing, student create and DB/MCP read-back, refresh, revoke and denial of revoked access.
- First student write test used an extraneous confirmation field for the basic tool; corrected the test to match the existing strict schema without changing the tool.
- Test code: services/mcp/signed-rehearsal.mjs; reusable harness: scripts/rehearse-independent-runtime.sh (requires prebuilt exact baseline infrastructure images and Bun). The harness uses only synthetic credentials and loopback; never use production volumes.
- All disposable containers and volumes removed; live Web and MCP metadata still return HTTP 200, live main unchanged.
- This does not prove production proxy, browser E2E, full scope/tenant parity, actual independent production outages or rollback. The change remains open.

## Continuation: server-local image, direct proxy and release controls

- Exact previous source checkpoint `14b3cd2890837b5e5d89e66009d8ca5b2093e134`: all five existing GitHub workflow families green: CI 46279743039, E2E 46279742290, Security 46279742237, self-host Compose 46279742222, backup/restore 46279742240. These do not themselves exercise a split production installation.
- Optimized standalone Docker build using a read-only dependency-stage bind mount, retaining npm ci and the existing lockfile. Actual aiserver build succeeded in 38.5 s, 362,763,553-byte image, non-root bun user, Bun 1.4.5. Rehearsal image identifier sha256:21ac26663bae526c5ecc218d401e78e6aac2942ff5e2f0df7c0411d0216c4848. This image predates the new source-revision labels; it is not an accepted release image.
- Actual Traefik v3.6, standalone Bun image, disposable Supabase, separate exact-path proxy routes, loopback-only ingress. Signed client registration, consent, PKCE, replay denial, 301 tools, persisted student write/read-back, refresh and revoke passed through the proxy while the HTTP Web fixture was stopped. With MCP stopped, the Web fixture stayed reachable. MCP was recreated independently; DB and Web fixture container identities remained unchanged. Outage requests timed out as expected for stopped upstreams. All disposable containers and volumes removed. The Web fixture is NOT the actual Next.js application; this is not full Web outage acceptance.
- Added separate GitHub test-only workflow for actual Next.js/Bun images, signed browser parity suites, and lesson preview/commit/replay during Web outage plus website student read/write during MCP outage. New workflow result pending.
- Source candidate: exact-path Traefik HTTPS/HTTP redirect labels (existing production entrypoints/resolver verified), build revision/component labels, fail-closed component deployment gate and read-only actual container observer. Ten synthetic Python tests passed; original and separate Compose checks, TypeScript, targeted lint, YAML parse, and strict OpenSpec validation passed. Candidate gate/observer are **not installed or active**. Existing GitHub release command and installed combined-resource gate stay unchanged pending live setup.
- Existing production resource still on v0.2.1; read-only inventory observed one account and teacher, zero students, lessons, OAuth grants and Storage objects; baseline migration unchanged. Site, MCP discovery and API Auth health returned HTTP 200. Original three volume mounts and production image identities retained.
- Available host capacity declined to roughly 3.6 GB (98% utilization) after building test images. No shared Docker cache/image prune, no unrelated changes. Release and recovery reserve not established.
- Existing private R2 backup bucket is accessible for inventory (no public domain). November 29 remote backup is incomplete: config and Storage objects present, database and manifest not present. Cloudflare credential-management operation was declined. Do not bypass this restriction, expose backup bytes/keys or claim off-host recovery acceptance.
- Current Coolify token reads the existing project and application but server enumeration was denied (403). New-resource creation authorization and actual supported settings must be established; no direct Coolify database writes or permission bypass. Actual installed proxy TLS resolver `letsencrypt` and `https` entrypoint verified.
