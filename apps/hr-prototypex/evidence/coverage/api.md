# API — built and tested

Everything the server realizes, from the Specs. **Built**: the code for it exists. **Tested**: passing scenarios prove it through the API (a requirement a passing test proves is built). **Exercised**: the share of the backend's code lines the tests ran.

| | Want | Have | % |
|---|---|---|---|
| Requirements built | 37 | 9 | 24% |
| Requirements tested | 37 | 9 | 24% |
| Backend code exercised | 80% of its lines | not measured | — |

Current slice: capability **ad-hoc-case-activities**. Nothing is deferred: everything the Specs state is in scope.

| Requirements | Want | Tested | Built, not tested | Failing | Deferred | Missed |
|---|---|---|---|---|---|---|
| Use cases | 6 | 5 | 0 | 0 | 1 | 0 |
| Business rules | 10 | 3 | 0 | 0 | 7 | 0 |
| Entity operations | 17 | 0 | 0 | 0 | 17 | 0 |
| Features | 4 | 1 | 0 | 0 | 0 | 3 |

## Use cases

| Requirement | State | Proven by |
|---|---|---|
| Coordinate case work | 🗓️ deferred until a later slice | — |
| Correct employee details | ✅ tested | ✅ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Establish employee record | ✅ tested | ✅ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Record performance discussion | ✅ tested | ✅ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Assign employee to project | ✅ tested | ✅ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Prepare client project | ✅ tested | ✅ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |

## Business rules

| Requirement | State | Proven by |
|---|---|---|
| Assignment approval required | ✅ tested | ✅ [A coordinator cannot commit an employee directly, without an approved request](../../app/tests/features/assignment-commitment.feature#L100) |
| Assignment approval sequence | ✅ tested | ✅ [Assignment approvals preserve order, history, identity and atomic confirmation](../../app/tests/runtime.feature#L18) |
| Assignment commitment | ✅ tested | ✅ [Concurrent 40% and 60% assignments on valid dates are accepted](../../app/tests/features/assignment-commitment.feature#L22)<br>✅ [Adding 1% on a day already allocated 100% is refused](../../app/tests/features/assignment-commitment.feature#L29)<br>✅ [Two 60% assignments sharing only their boundary day are refused](../../app/tests/features/assignment-commitment.feature#L39)<br>✅ [An assignment outside the employment dates is refused](../../app/tests/features/assignment-commitment.feature#L48)<br>✅ [An assignment outside the project dates is refused](../../app/tests/features/assignment-commitment.feature#L54)<br>✅ [Shortening employment so an assignment falls outside it is refused](../../app/tests/features/assignment-commitment.feature#L60)<br>✅ [Zero allocation is refused](../../app/tests/features/assignment-commitment.feature#L72)<br>✅ [An end before the start is refused](../../app/tests/features/assignment-commitment.feature#L78)<br>✅ [100% on one valid day is accepted](../../app/tests/features/assignment-commitment.feature#L84)<br>✅ [Extending employment keeps its assignments and is accepted](../../app/tests/features/assignment-commitment.feature#L90)<br>✅ [A coordinator cannot commit an employee directly, without an approved request](../../app/tests/features/assignment-commitment.feature#L100) |
| Case structure | 🗓️ deferred until a later slice | — |
| Client project match | 🗓️ deferred until a later slice | — |
| Configured contact role | 🗓️ deferred until a later slice | — |
| Employment interval | 🗓️ deferred until a later slice | — |
| Project interval | 🗓️ deferred until a later slice | — |
| Review interval | 🗓️ deferred until a later slice | — |
| Single responsible | 🗓️ deferred until a later slice | — |

## Entity operations

| Requirement | State | Proven by |
|---|---|---|
| AssignmentRequest · read | 🗓️ deferred until a later slice | — |
| AssignmentRequest · create | 🗓️ deferred until a later slice | — |
| AssignmentRequest · update | 🗓️ deferred until a later slice | — |
| ClientContact · read | 🗓️ deferred until a later slice | — |
| ClientContact · create | 🗓️ deferred until a later slice | — |
| ClientContact · update | 🗓️ deferred until a later slice | — |
| Client · read | 🗓️ deferred until a later slice | — |
| Client · create | 🗓️ deferred until a later slice | — |
| Employee · read | 🗓️ deferred until a later slice | — |
| Employee · create | 🗓️ deferred until a later slice | — |
| Employee · update | 🗓️ deferred until a later slice | — |
| PerformanceReview · read | 🗓️ deferred until a later slice | — |
| PerformanceReview · create | 🗓️ deferred until a later slice | — |
| ProjectAssignment · read | 🗓️ deferred until a later slice | — |
| ProjectAssignment · create | 🗓️ deferred until a later slice | — |
| Project · read | 🗓️ deferred until a later slice | — |
| Project · create | 🗓️ deferred until a later slice | — |

## Features

| Requirement | State | Proven by |
|---|---|---|
| foreign-key-indexes | ❌ missed | — |
| optimistic-concurrency | ✅ tested | ✅ [Assignment approvals preserve order, history, identity and atomic confirmation](../../app/tests/runtime.feature#L18) |
| standard-errors | ❌ missed | — |
| storage-naming | ❌ missed | — |

## Code exercised by the tests

Not measured yet: no instrumented run of the backend left a coverage summary under `evidence/coverage/raw/`.
