## ADDED Requirements

### Requirement: Shared native chess-rule authority for material admission
The application SHALL use an exact released registry version of the ForcePly GigaChess native rules engine for standard chess position and move validation, without a duplicate rules implementation. Untrusted PGN and puzzle moves MUST undergo checked native admission, with existing resource and variant limits preserved.

#### Scenario: Validate a reviewed black-to-move puzzle
- **WHEN** a teacher submits a black-start position and numbered SAN continuation
- **THEN** the move number and side SHALL be checked against the board's actual fullmove and named black-side value
- **AND** every move SHALL be validated by the checked native engine before the continuation may be saved.

#### Scenario: Reject an illegal subvariation without weakening review
- **WHEN** a PGN includes a valid mainline but an illegal or null move in a variation, exceeds the current resource limits, or violates the standard chess setup boundary
- **THEN** the learning-material review SHALL reject the PGN without persistence
- **AND** the website and MCP SHALL use the same admission service.

#### Scenario: Qualify an engine dependency upgrade without changing persistence
- **WHEN** the native engine is upgraded
- **THEN** a frozen exact registry dependency, old/new synthetic behavior evidence and complete hosted correctness and security checks SHALL qualify the change
- **AND** no schema, material-storage format or production deployment SHALL change as part of that migration.
