Feature: HR application workflows
  The acceptance outline of each use case. Each business rule's cases are listed in its own requirement and
  run, both ways, by tests/scenarios/business-rules.

  @establish-employee-record @employee.create @employee.read @e2e
  Scenario: Establish an employee record
    Given the HR Administrator is acting on behalf of the organization
    When the HR Administrator reviews and creates a new employee record
    Then the employee is available for reviews and assignments

  @correct-employee-details @employee.update @e2e
  Scenario: Correct employee details
    Given an existing employee record
    When the HR Administrator updates the employee's details
    Then the correction is saved without breaking existing commitments

  @record-performance-discussion @performance-review.create @e2e
  Scenario: Record a performance discussion
    Given an employee and a People Manager
    When the People Manager records the completed discussion
    Then the performance review is recorded against the employee

  @prepare-client-project @client.create @client-contact.create @client-contact.update @project.create @e2e
  Scenario: Prepare a client project
    Given a client and its project contact
    When the Project Coordinator creates the project and assigns its contact role
    Then the project is ready for staffing

  @assign-employee-to-project @assignment-request.create @assignment-request.update @project-assignment.create @e2e
  Scenario: Assign an employee to a project
    Given a project, employee, manager, and client contact
    When the approvers complete the assignment request in sequence
    Then one confirmed assignment is created atomically

  @coordinate-case-work @work-item.create @work-item.update @work-item.tree @work-item.link @work-item.reclassify @work-item.complete @comment.add @e2e
  Scenario: Coordinate case work
    Given a case with follow-up work
    When the coordinator creates, assigns, updates, links, and completes work
    Then the case history records the coordinated work
