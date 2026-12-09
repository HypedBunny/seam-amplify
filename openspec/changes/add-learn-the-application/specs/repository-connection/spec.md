# Spec Delta

## ADDED Requirements

### Requirement: A system holds up to five repositories
The owner of a system SHALL be able to add a repository to it and remove one from it, and a system SHALL hold between one and five repositories. A repository SHALL be in one system only.

#### Scenario: The owner adds a repository
- **WHEN** the owner adds a repository that the application can see and that is in no other system
- **THEN** the system lists it, its next look reads it, and its model is marked out of date

#### Scenario: A sixth repository
- **WHEN** the owner tries to add a sixth repository
- **THEN** Seam refuses and says that a system holds at most five

#### Scenario: The last repository
- **WHEN** a system has one repository
- **THEN** Settings shows no "Remove" for it
