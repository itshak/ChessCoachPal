# Tasks (source and operational acceptance tracked separately)

## 1 Inventory and coordination
- [x] Read AGENTS, relevant ADRs, current runtime/routes/release scripts and GUI #280. Coordinate exclusive file ownership and shared files.
- [ ] Inspect actual server/Coolify/proxy/volume/data/capacity/credential ownership without leaking values. Verify same-host path routing in installed version.
- [ ] Audit shared framework dependencies and choose minimal HTTP adapter. Pin Bun candidate, execute runtime evaluation and record evidence; Node LTS fallback only with rationale.
## 2 Standalone runtime
- [x] Add independent TypeScript service and Dockerfile, minimal shared framework-neutral adapters, preserve domain/registry/security; no Next runtime or GUI relocation.
- [ ] Port MCP transport, OAuth/discovery and secure localized consent/cookie path; coordinate minimal connector links; prove new direct routing, remove legacy handler only when safe.
- [ ] Add protocol, auth, security, dependency and signed parity tests including large material review and runtime parity. Record benchmarks and selected runtime.
## 3 Infrastructure/release
- [ ] Separate Supabase Compose, exact active volume adoption, private networking, infrastructure-owned Auth templates, explicit migration lifecycle/default-off jobs.
- [ ] Independent local builds/readiness/logging/restart/rollback, component manifest; optional GHCR opt-in only if worthwhile.
- [ ] Refactor restricted release gate/workflow and private-repo auth readiness, exact tag/SHA, dependency-aware selective deployments; disable unverified auto-deploy.
- [ ] Create repeatable supported CLI/API setup and rollback documentation; no secret values committed.
## 4 Rehearsal and source
- [ ] Isolated synthetic runtime, proxy, auth, restore, independent stop/redeploy, mixed versions and rollback; no real provider traffic.
- [ ] Integrate current main, resolve GUI shared-file coordination, exact CI/typecheck/lint/parity/schema/pre1/security/E2E/Docker/Compose/restore/strict OpenSpec green.
## 5 Actual live setup
- [ ] Execute aiserver sudo/Coolify API/CLI configuration of three independent resources, secrets privately, DNS/TLS/network/routes/git access/gate.
- [ ] Verify preservation/recovery/capacity/rollback and coordinate accepted exact release; no unaccepted GUI deployment.
- [ ] Perform live switch, confirm actual exact versions, account/data/storage, direct route, isolation and rollback per acceptance; no unrelated changes.
- [ ] Update canonical spec, ADR cross-references, AGENTS/hosting/connectors/release docs, actual manifest/status/tracker; record deferred native tests or blockers, archive only after source and live acceptance.

See implementation-evidence.md for partial progress on the remaining combined tasks. Do not mark a task complete when its live verification clause is outstanding.


## 2026-12-07 automatic application-only release amendment
- [ ] Review and merge automated mixed-pair CI evidence, exact schema guard,
  application-only dispatch and existing-release retry; verify hosted mixed
  rehearsal and gate refusal/rollback tests.
- [ ] After actual independent infrastructure acceptance, install reviewed
  controls, activate root-owned automatic mixed-release policy and verify
  an automatic single-app and shared-app release with unchanged DB identity.
  No automatic infrastructure or database deployment.
