# Tasks

- [ ] Trace the current manual and automatic egress paths and confirm they can share the existing provider reservation and cooldown without weakening one-shot confirmation or changing the frozen schema.
- [ ] Package a one-shot TypeScript worker command using the existing operator pass, authority and transport. Make provider scope, run duration and batch limits explicit; reject absent or invalid trusted config without dispatch.
- [ ] Add disabled-by-default deployment scheduler wiring. Validate overlap handling, process shutdown, bounded execution, and worker-only configuration. Do not add an HTTP trigger or production activation.
- [ ] Prove isolated staging through the packaged scheduler entry point: provider off/zero-budget, revoked or changed handles before and during fetch, archived and foreign-owner records, missing/timeout/429 responses, cooldown and quota rollover, combined manual/scheduled traffic, overlap and lease expiry, no duplicate receipt/evidence, and pause/restore holds.
- [ ] Verify independent website and delegated MCP read-back of the same successful and failed synthetic refresh, with no new teacher operation and unchanged manual confirmation, tenant scope and last-good evidence.
- [ ] Record resource and backlog measurements, verify redacted operational summaries, and write the pause/reconcile/resume runbook. Record exact source and passing schema freeze, CI, signed E2E, strict parity, security, Compose and synthetic restore evidence before closing the execution slice.
- [ ] Document the separate policy/privacy and operator sign-off needed for any live pilot; leave real schedules and egress disabled pending that decision.
