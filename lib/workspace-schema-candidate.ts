/** The ADR-0042 exact canonical schema is the only supported runtime schema.
 * This static marker is retained at existing shared call sites; it is not a
 * configuration switch and never selects a legacy schema. */
export function workspaceSchemaCandidateEnabled(): true {return true;}
