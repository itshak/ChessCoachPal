## ADDED Requirements

### Requirement: Enrollment during scoped learner import
An import into a selected workplace SHALL persist the reviewed learner and enrollment atomically.

#### Scenario: The target workplace is outside the authenticated teacher scope
- **WHEN** the target workplace is outside the authenticated teacher scope
- **THEN** reject the import without creating a learner or enrollment.
