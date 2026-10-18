Feature: Runnable prototype verification
  The executable assertions live in startup.test.ts, browser/workflows.spec.ts and the full regression runner.
  The runner translates their current results for the Method's Cucumber-only Check reader.

  @feature:app-start-contract/one-command-start
  Scenario: Fresh database startup and safe restart
    Then the executable startup integration test proves database creation, seed, restart, health and unrelated-port refusal

  @feature:build-and-regression/test-log-present
  Scenario: Full regression output is captured
    Then both executable suites pass and the runner writes their current output and successful exit to test.log

  @establish-employee-record @correct-employee-details @record-performance-discussion @prepare-client-project @assign-employee-to-project
  Scenario: All five business workflows execute through the browser and persist in PostgreSQL
    Then the browser workflow scenario including its database readback passes in the current regression run

  @rule:assignment-approval-sequence @feature:optimistic-concurrency/increments @feature:optimistic-concurrency/stale-rejected @feature:optimistic-concurrency/no-silent-overwrite
  Scenario: Assignment approvals preserve order, history, identity and atomic confirmation
    Then the six assignment request integration tests and complete approval browser workflow pass in the current regression run
