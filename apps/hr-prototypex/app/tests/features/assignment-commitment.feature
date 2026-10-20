@rule:assignment-commitment
Feature: Assignment commitment
  An employee's assignments may not total more than 100% on any day, and each assignment falls
  within the employee's employment and the project's dates (specs/requirements/rules/assignment-commitment.md).

  Background:
    Given these Clients exist:
      | name             |
      | Northstar Studio |
    And these Projects exist:
      | name    | description        | startDate  | endDate    | deliversWorkFor  |
      | Rollout | Platform rollout   | 2026-01-01 | 2026-12-31 | Northstar Studio |
      | Atlas   | Data migration     | 2026-01-01 | 2026-12-31 | Northstar Studio |
    And these Employees exist:
      | fullName  | email               | jobTitle | startDate  | endDate    |
      | Maya Chen | maya@example.test   | Designer | 2026-01-01 |            |
      | Leo Park  | leo@example.test    | Engineer | 2026-01-01 | 2026-06-30 |

  # A commitment is made by a confirmed assignment request (the approval service, as the system), never
  # by a role directly (rule assignment-approval-required); the commitments it may make are made here
  # as the system, which is what a confirmation does, and the rule still checks each one.
  Scenario: Concurrent 40% and 60% assignments on valid dates are accepted
    Given these ProjectAssignments exist:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Research       | 2026-03-01 | 2026-03-31 | 40                | Maya Chen | Rollout   |
      | Design         | 2026-03-01 | 2026-03-31 | 60                | Maya Chen | Atlas     |
    Then there are 2 ProjectAssignments

  Scenario: Adding 1% on a day already allocated 100% is refused
    Given these ProjectAssignments exist:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Research       | 2026-03-01 | 2026-03-31 | 100               | Maya Chen | Rollout   |
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Review         | 2026-03-15 | 2026-03-15 | 1                 | Maya Chen | Atlas     |
    Then it is refused 422 by rule assignment-commitment
    And there are 1 ProjectAssignments

  Scenario: Two 60% assignments sharing only their boundary day are refused
    Given these ProjectAssignments exist:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Research       | 2026-03-01 | 2026-03-15 | 60                | Maya Chen | Rollout   |
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Design         | 2026-03-15 | 2026-03-31 | 60                | Maya Chen | Atlas     |
    Then it is refused by rule assignment-commitment

  Scenario: An assignment outside the employment dates is refused
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns  | belongsTo |
      | Support        | 2026-06-01 | 2026-07-31 | 50                | Leo Park | Rollout   |
    Then it is refused by rule assignment-commitment

  Scenario: An assignment outside the project dates is refused
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Wrap-up        | 2026-12-01 | 2027-01-15 | 50                | Maya Chen | Rollout   |
    Then it is refused by rule assignment-commitment

  Scenario: Shortening employment so an assignment falls outside it is refused
    Given these ProjectAssignments exist:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Research       | 2026-05-01 | 2026-05-31 | 50                | Maya Chen | Rollout   |
    When the hrAdministrator updates the Employee "Maya Chen":
      | endDate    |
      | 2026-04-30 |
    Then it is refused by rule assignment-commitment
    And the Employee "Maya Chen" has:
      | endDate |
      |         |

  Scenario: Zero allocation is refused
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Idle           | 2026-03-01 | 2026-03-31 | 0                 | Maya Chen | Rollout   |
    Then it is refused by rule assignment-commitment

  Scenario: An end before the start is refused
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Backwards      | 2026-03-31 | 2026-03-01 | 50                | Maya Chen | Rollout   |
    Then it is refused by rule assignment-commitment

  Scenario: 100% on one valid day is accepted
    Given these ProjectAssignments exist:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Launch day     | 2026-03-02 | 2026-03-02 | 100               | Maya Chen | Rollout   |
    Then there are 1 ProjectAssignments

  Scenario: Extending employment keeps its assignments and is accepted
    Given these ProjectAssignments exist:
      | responsibility | startDate  | endDate    | allocationPercent | assigns  | belongsTo |
      | Support        | 2026-05-01 | 2026-05-31 | 50                | Leo Park | Rollout   |
    When the hrAdministrator updates the Employee "Leo Park":
      | endDate    |
      | 2026-12-31 |
    Then it is accepted

  @rule:assignment-approval-required
  Scenario: A coordinator cannot commit an employee directly, without an approved request
    When the projectCoordinator creates a ProjectAssignment:
      | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
      | Design         | 2026-03-01 | 2026-03-31 | 60                | Maya Chen | Atlas     |
    Then it is refused 422 by rule assignment-approval-required
    And there are 0 ProjectAssignments
