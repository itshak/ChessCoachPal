# Online rating sync runtime

## ADDED Requirements

### Requirement: The schedule SHALL invoke a bounded one-shot worker
The operator-managed schedule SHALL invoke the packaged ChessCoachPal TypeScript worker out of band from website and MCP requests. The worker SHALL use the existing durable queue, enforce a bounded batch and deadline, exit when finished, and default to disabled. It SHALL accept no public invocation.

#### Scenario: Disabled scheduled run
- **WHEN** deployment enablement is missing or the provider has no budget
- **THEN** the worker SHALL not enqueue, claim or dispatch.

#### Scenario: Overlapping enabled scheduled runs
- **WHEN** two enabled invocations compete for the same due work
- **THEN** the database SHALL admit at most one valid claim for that job at a time, and the work SHALL not produce a duplicate observation.

### Requirement: Manual and scheduled calls SHALL share provider limits
All callers subject to the same upstream policy SHALL use the same authoritative provider coordination, including reservation, quota and cooldown. Scheduled work SHALL refresh only due, eligible, opted-in public account bindings and SHALL not backfill historical ratings.

#### Scenario: A scheduled refresh hits a provider cooldown
- **WHEN** a provider rate-limits a scheduled request and the cooldown is recorded
- **THEN** both scheduled and manual paths subject to that limit SHALL respect the cooldown; retries SHALL be deferred and the last good observation SHALL remain intact.

### Requirement: The worker SHALL enforce current permission at dispatch and persistence
The runtime SHALL reuse authoritative learner, provider, binding, consent and lease checks. It SHALL store only normalized evidence through canonical finalization and SHALL keep website and MCP read-back consistent.

#### Scenario: Consent changes during a refresh
- **WHEN** current consent or the binding no longer matches before dispatch, or changes while the GET is in flight
- **THEN** the worker SHALL suppress dispatch when it observes the change before sending, and the persistence gate SHALL reject stale evidence if the change occurs after sending.

### Requirement: Operator controls SHALL fail closed
The runtime SHALL provide redacted operational outcomes and SHALL remain disabled in live environments until a separately approved pilot. Uncertain reservations SHALL follow the existing operator hold and reconciliation procedures.

#### Scenario: A restored reservation is uncertain
- **WHEN** a staging restore contains a reservation whose previous dispatch cannot be established
- **THEN** normal scheduled runs SHALL not replay the restored token; the provider SHALL remain held pending deliberate reconciliation.
