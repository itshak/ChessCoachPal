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
   page stays on Web; same-host cookies remain intact. Keep existing Next
   route wrappers until the verified cutover, then retire the duplicate
   production handlers with an independently reviewed release.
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
  arbitrary shell/Docker/sudo access. Keep separate scope-limited API
  tokens for Web and MCP at the private configured token files; no
  infrastructure deploy credential in that account. Git mirror and optional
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

### One-time supported provisioning authorization

The resource-scoped existing deployment token cannot create sibling resources:
the actual Coolify create endpoint returned HTTP 403 after a successful dry
run. Obtain an authorized temporary project-scoped setup token (read, write,
deploy), through Coolify Keys & Tokens, using a root-only file on the server
rather than chat, logs or GitHub. Do not replace the restricted routine
deployment identity. Run scripts/prepare-coolify-components.py in plan mode
first; then explicitly apply each component only after review. The script
does not deploy, assign domains, clone secrets, or change the existing
resource. Reconcile actual returned resource IDs before continuing. Revoke
the temporary setup token once setup has been accepted.

The candidate release workflow runs plan before deploy. Until the new forced
command is installed, the old command must reject the plan and deployment
must stop. First split release bootstrap needs explicit operator-controlled
activation; do not bypass the failed plan.

A local encrypted backup and successful local restore are not proof of
off-host recovery. Provide a narrowly scoped upload/verification credential
for the existing private backup bucket and independently recoverable key
custody. Verify the complete encrypted backup plus manifest remotely before
switching traffic. Do not send backup bytes or recovery keys through chat.
