# ADR-0039 independent runtime deployment candidate

**Status: implementation/rehearsal; not the live operating procedure yet.**
See ADR-0039 and the active OpenSpec change. Retain the combined resource and
its installed release gate until the complete live acceptance is recorded.
Never apply this guide to an unaccepted GUI release or a populated schema change.

## Preparation and supported Coolify configuration

Use a supported, authorized Coolify API/CLI or authenticated UI session.
Inspect actual resource IDs, existing volume names, image IDs, source,
health and configuration before changing anything. Preserve the current
project/environment and public API domain. Do not manipulate Coolify's DB,
extract credentials into a chat, or attempt to bypass a denied operation.

1. Confirm disk reserves for the local Web and MCP builds, exact rollback
   images, WAL and isolated restore. Take a current encrypted off-host
   database, Storage and configuration backup; verify remote checksums and
   independent recovery of keys and restored data. Retain all old volumes.
2. Prefer the existing combined Coolify resource for infrastructure-only
   ownership. Set its Git Compose path to /docker-compose.infrastructure.yml
   only during the rehearsed cutover. Set all three CCP_*_VOLUME variables to
   the exact existing named volumes; they are external and must exist.
   Keep identical Supabase images, signing keys, DB credentials, Storage
   configuration and signup/email policy. Never enable the explicit-migration
   profile or cron in a routine deployment. No simultaneous writers.
3. Create two independent Git Dockerfile application resources using the
   same exact published source. Web uses /Dockerfile and internal port 3000;
   MCP uses /Dockerfile.mcp and internal port 3001. Keep local builds and
   image retention, disable automatic pushes, use explicit health checks
   and no host-port mappings. Use restricted Git deploy access and a
   read-only release-lookup credential if the repository becomes private.
   Enable SOURCE_COMMIT build availability; image revision label must
   match the checked-out SHA. Pass public NEXT_PUBLIC_* settings to the Web
   builder, secrets only at runtime. Existing Supabase URL/anon key and
   cryptographic session/token keys must be consistent across runtimes.
   Never give either application PostgreSQL/JWT-signing/S3 credentials.
4. Web has the root HTTPS route. Candidate MCP labels are in
   docker/traefik/mcp-route-labels.example.yml. Verify Coolify supports
   editable labels in the installed version; use exact Path rules with
   explicit priority, no prefix stripping, and no fallback to Web on an
   unavailable MCP. Verify TLS, both metadata paths, registration, token,
   revoke and consent on the existing canonical public origin. The login
   page stays on Web; same-host cookies remain intact. Set Web runtime CCP_MCP_STANDALONE=1. This makes all legacy
   Next MCP/OAuth/discovery wrappers fail closed with HTTP 503 if the
   Docker-provider route disappears; no silent Web fallback. Combined
   self-host/development adapters remain shared, not duplicate domain code.
5. Infrastructure-owned templates remain private at auth-templates:8080.
   Confirm all six templates via the Auth network even when both apps stop.
   Reconcile public API health, browser signup policy, SMTP configuration
   and all volume identities. No real provider traffic during rehearsal.

## Release controls

The candidate scripts/component-release-gate.py preserves the existing
restricted SSH command shape (deploy TAG SHA) and adds status/plan.
The existing installed combined-resource gate remains authoritative until
the split has been accepted. Do not switch it merely because code exists.

- Install the new gate and scripts/component-release-plan.py in a root-owned
  non-writable directory. The restricted deployment user must not have
  arbitrary shell/Docker/sudo access. Prefer separate scope-limited API
  tokens for Web and MCP at the private configured token files. An explicit
  root-owned credential_mode=project setting allows the operator-provided
  ChessCoachPal-project-scoped credential instead; its provider scope is
  broader, so the root-owned request allowlist must reject infrastructure,
  unrelated resources, arbitrary configuration writes and arbitrary methods.
  Never give the deploy user the administrative setup token. Git mirror and optional
  authenticated GitHub release lookup must be restricted to this repository.
- Root-owned /etc/chesscoachpal-release/components.json defines enabled,
  three unique resources, minimum_free_bytes (at least 3 GiB; use higher
  reserves based on measured capacity), actual Compose service names and
  revision_label/healthless flags, and exact persistent volume mounts
  keyed by db/storage service and destination. Actual Coolify Docker
  labels must be verified before populating the service map. Do not guess.
- Root-owned scripts/attest-coolify-components.py writes an atomic
  /var/lib/chesscoachpal-release/actual.json snapshot from running Docker
  containers. Test this on actual resources and arrange periodic refresh
  (less than 180 seconds); if the snapshot is stale, mixed or unverified,
  the gate refuses. Keep parent directories root-owned and non-writable.
  Record actual image IDs, starts, source, runtime and release version in
  the operational manifest; never claim a skipped image was rebuilt.
- The candidate refuses infrastructure changes during routine releases.
  Shared Web/MCP changes need a root-owned exact-release approval recording
  target SHA, actual from-SHAs for all three components, verified mixed-version
  compatibility and deployment order. Validate published release, tag SHA,
  main ancestry, actual baseline source and local retained rollback image.
  Verify installed Coolify rollback-list/rollback response shapes before
  activation. Current version/resource/label behavior is not assumed.
- On failure stop further changes. Only use a retained exact rollback
  image when the prior deployment is terminal and verified; no schema
  downgrade. If deployment state is uncertain, stop and investigate.
  Restore the intended version only after health and signed read-back.

## Acceptance and safety

Run strict OpenSpec/schema/parity guards, exact CI and the independent
runtime workflow. Build on the deployment server by default. The new
GitHub workflow builds throwaway test images, not production registry
artifacts. Run the isolated rehearsal only with fresh explicitly named
volumes and loopback-only ingress; no source database writes. The
rehearsal's lightweight Web fixture is not full Next.js acceptance.

Production acceptance requires actual three resource IDs, direct HTTPS
route, preserved volumes/account/data/config, readiness and signed
tenant-scoped operations, independent stop/redeploy, unaffected container
IDs/start times, and rollback verified against retained image IDs.
Record current source/image/contract/runtime versions and exact live test
results. If any gate cannot be completed, leave the OpenSpec active and
the known-good live deployment unchanged.

### Persistent server credentials and supported provisioning

For authorized aiserver operations, use the root-owned credential files
defined in [AGENTS.md](../AGENTS.md):

- `/etc/chesscoachpal-secrets/coolify-setup.token`: administrative setup
  and repair. The operator provisioned this credential for one year.
- `/etc/chesscoachpal-secrets/r2.env`: direct S3 client access to the
  existing private chesscoachpal-backups bucket.

Do not request replacement credentials just because a session or agent
changed. Validate file type, owner and mode (root, 0600; parent 0700),
read values only inside the authorized server process, and report only
sanitized API status. The older routine release token cannot create sibling
resources. Keep that restricted release identity separate from the broader
setup credential. Rotate credentials when expired, compromised or at the
operator's direction. Do not expand routine release access.

Run scripts/prepare-coolify-components.py in plan mode first; then
explicitly apply each absent component only after review. The script does
not deploy, assign domains, clone secrets, or change the existing resource.
Reconcile actual returned resource IDs before continuing. Never recreate
an existing named component merely because its deployment is not active.

The candidate release workflow runs plan before deploy. Until the new forced
command is installed, the old command must reject the plan and deployment
must stop. First split release bootstrap needs explicit operator-controlled
activation; do not bypass the failed plan.

Use the existing private R2 credentials directly on aiserver with a
supported S3 client. Upload only encrypted archives and a checksum manifest
to unique, immutable backup prefixes; verify every object by downloading
and comparing SHA-256. Do not overwrite a differing existing object or
send credential values, recovery keys or plaintext backups through chat,
CI or source control. Confirm separately that recovery keys are accessible
off-host independently of the encrypted archives, and test a current
isolated restore before switching production traffic.

The stopped-resource environment configuration is repeatable with
`scripts/configure-coolify-components.py`. It verifies ownership, existing
environment/destination, stopped status, absent domains and disabled auto
deployment; plan mode prints key counts/public build-key names only.
Explicit apply copies an allowlisted set of current application variables
through the local authenticated Coolify API. Only the Web public build
arguments are build-time values. Database/JWT-signing/Storage/deploy
credentials are excluded. Both application containers resolve the existing
public Supabase gateway via the host-gateway alias. Review existing
configuration before rerunning against a changed environment; never use
this script for a running or domain-assigned resource.

### Selective published-release hook

#### Temporary frozen-infrastructure application-only mode

This optional transition does not transfer infrastructure ownership, authorize
a schema migration, certify independent infrastructure acceptance, or waive
off-host recovery-key custody. Keep the normal three-resource gate requirements
for the eventual cutover. During the transition, the root-owned configuration
may explicitly pin the existing combined resource's actual source SHA, the
reviewed published baseline SHA, the identical schema-contract hash, and the
exact six running service container IDs, image IDs/references and start times
(app, db, auth, rest, storage, gateway). The legacy app remains part of this
inventory; no independent auth-templates deployment is claimed. Require the
existing exact DB/Storage volume cohort and healthy services (only the legacy
gateway may lack a Docker health check).

The observer reports the real legacy source and topology, not the newer
application source. The gate checks every pinned identity, the unchanged schema,
ancestry from the approved baseline and the infrastructure diff against that
baseline. The existing pending infrastructure diff is reported explicitly as
deferred; any new infrastructure-affecting path, schema change, restart or
identity/volume drift fails closed. Only Web and MCP API writes are permitted,
with existing exact published-release, rollback, disk, isolation and coordinated
mixed-version approval requirements intact. No new API grant is needed.

Before activating this mode: merge the control-only change after required CI;
verify the root-owned configuration and actual live read-only attestation,
retained application rollback images, restricted identity, observer timer and
no-op plan on the current published release. Review the exact frozen baseline
as the operator. Keep the gate disabled if any prerequisite fails. No production
container restart is needed for the no-op verification. An infrastructure
cutover still requires the separate recovery and live-acceptance steps below.
Remove the transition pin only through that accepted cutover.


**Production checkpoint (2026-11-30, v0.2.3):** all release checks passed and
Web/MCP were independently upgraded through the operator-authorized Coolify
application API, preserving the original database container and rollback
images. The combined infrastructure resource still owns its legacy app and
does not provide the independent auth-templates service. Its legacy images
lack the required component/revision labels. The installed SSH command
rejects the new plan command; do not mistake that rejection for a build
failure. The root-owned component gate remains disabled. Normal independent
infrastructure activation requires infrastructure acceptance, independent
recovery-key custody, observer attestation and rollback validation. The
explicitly reviewed frozen-infrastructure application-only mode above is a
separate transition, not a substitute for those cutover checks. Do not mark the pending infrastructure paths as deployed merely
because both application containers run the current release.

GitHub Actions uses the existing restricted SSH deployment identity to run
`plan TAG SHA` followed by `deploy TAG SHA`. The server verifies the exact
published release, main ancestry, per-component deployed source revisions,
fresh health and container identity, and retained local rollback image.
A Web-only diff deploys Web alone; an MCP-only diff deploys MCP alone;
shared runtime code or actual dependency changes select both, with reviewed
mixed-version order; documentation, tests, release-control files and a
root product-version-only change select no application. Infrastructure
changes fail closed for a separate authorized deployment. Unclassified
runtime paths are treated conservatively. Skipped components retain their
actual version and image identity. Affected-component dispatch and
unaffected identities are independently checked; the post-deploy snapshot
must be observed after the deployment terminates.

The new server-local root-owned scripts are staged under
`/usr/local/libexec/chesscoachpal-components/`, with an exact resource
and volume allowlist at `/etc/chesscoachpal-release/components.json`
(disabled until live acceptance), the unprivileged deployment user's Git
mirror at `/var/lib/chesscoachpal-deploy/repository.git`, and disabled
observer service/timer templates in the same root-owned script directory.
The disabled gate was executed under the restricted release identity and
correctly refused to deploy. Do not activate the observer or replace the existing forced SSH entrypoint
until either the accepted split installation or the separately reviewed
frozen-infrastructure application-only mode, least-privilege application
credentials and verified rollback are ready.
The broad operator setup token is never exposed to the release user.

### Operator-selected project-scoped deployment credential

The operator provisioned one ChessCoachPal project-scoped API credential
at `/var/lib/chesscoachpal-deploy/.config/coolify-web-token` and requested
its use for both applications. This regular file must belong to ccpdeploy
with mode 0600; do not copy it to logs or source. In project mode the gate
uses this single file and enforces the exact selected application's UUID,
read/rollback-image endpoints, release-only PATCH fields, deploy/rollback
request bodies and deployment IDs returned by those authorized requests.
Infrastructure changes remain separately authorized and refused by ordinary
release dispatch. The provider credential itself is not per-application;
compromise of the deployment account/credential therefore has a broader
project blast radius than separate resource tokens. No global setup token
is used. For two separately scoped tokens, use the default per-resource
mode. The credential-mode setting must be root-owned and reviewed before
activation.


### Owner-approved automatic Web/MCP policy (2026-12-07)

This is an application-only release path, not automatic infrastructure
deployment. Keep Coolify's unrestricted push-triggered deployment disabled.
GitHub publication invokes the restricted workflow automatically; a manual
retry from main can select an already published tag without republishing it.
The workflow reads actual attestation via `status`. For a shared update it
runs the independent runtime workflow with the exact candidate, actual Web,
actual MCP and actual infrastructure SHAs. Both mixed pairs and the final
candidate pair must pass signed isolated tests. The workflow supplies the
GitHub run ID and run attempt to `plan` and `deploy`. The server independently
checks the allowed repository/workflow/main ancestry, successful exact-named
job, current run attempt, starting SHAs and schema lock. It never trusts a
caller-supplied compatibility flag. The resulting order is MCP then Web;
single-app updates do not need this extra mixed test. Plan and deploy repeat
checks under the existing release lock; a changed cohort must be tested again.

Activation is a **one-time operator task after the actual independent
infrastructure cutover**:
1. Finish and record the authorized clean cutover or retained-data transition.
   Verify exact public routes, account flow, actual three resource IDs,
   six infrastructure services, mounts, health and prior rollback images.
2. Reconcile the root-owned observer inventory to the actual independent
   deployment (including fresh volume names if approved); remove the frozen
   legacy mode only after verification. Do not edit attestation JSON by hand.
3. After required CI is green and reviewed source is merged, install the
   reviewed `component-release-gate.py` and `component-release-plan.py` in
   the existing root-owned libexec location, with a retained previous copy.
   Keep the restricted SSH identity and allowlisted API calls. Do not install
   a broader credential or enable infrastructure deployment. Validate the
   existing forced-command entrypoint can forward the optional numeric CI
   evidence arguments; do not allow arbitrary shell commands.
4. Set `automatic_mixed_releases` to JSON `true` in the root-owned
   components.json only after the accepted independent topology and reviewed
   controls are in place. For private GitHub, the existing repository-scoped
   release-lookup identity must have read-only contents and Actions metadata
   permission; if unavailable stop and report, never expand deployment
   privileges. Verify the read-only status and exact published no-op plan.
5. Rehearse a new compatible application-only published release and a shared
   release, verifying unchanged infrastructure IDs, start times and volume
   cohort, rollback behavior, and exact resulting app revisions. A failed
   test or stale/missing CI evidence blocks shared deployment. Incompatible
   mixed releases require correction or a separately approved coordinated
   maintenance operation. Do not assert automatic deployment is operational
   until this real acceptance passes.

No ordinary release hook may deploy PostgreSQL, Auth, REST, Storage, gateway,
Auth templates or a migration job. Infrastructure changes remain separate
because these services share one database-owning Coolify resource.
