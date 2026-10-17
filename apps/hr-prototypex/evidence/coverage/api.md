# API — built and tested

Everything the server realizes, from the Specs. **Built**: the code for it exists. **Tested**: passing scenarios prove it through the API (a requirement a passing test proves is built). **Exercised**: the share of the backend's code lines the tests ran.

| | Want | Have | % |
|---|---|---|---|
| Requirements built | 29 | 1 | 3% |
| Requirements tested | 29 | 1 | 3% |
| Backend code exercised | 80% of its lines | not measured | — |

Nothing is deferred: everything the Specs state is in scope.

| Requirements | Want | Tested | Built, not tested | Failing | Deferred | Missed |
|---|---|---|---|---|---|---|
| Use cases | 5 | 0 | 0 | 5 | 0 | 0 |
| Business rules | 6 | 1 | 0 | 0 | 0 | 5 |
| Entity operations | 14 | 0 | 0 | 0 | 0 | 14 |
| Features | 4 | 0 | 0 | 0 | 0 | 4 |

## Use cases

| Requirement | State | Proven by |
|---|---|---|
| Correct employee details | ❌ tests failing | ❌ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Establish employee record | ❌ tests failing | ❌ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Record performance discussion | ❌ tests failing | ❌ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Assign employee to project | ❌ tests failing | ❌ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |
| Prepare client project | ❌ tests failing | ❌ [All five business workflows execute through the browser and persist in PostgreSQL](../../app/tests/runtime.feature#L14) |

## Business rules

| Requirement | State | Proven by |
|---|---|---|
| Assignment commitment | ✅ tested | ✅ [Concurrent 40% and 60% assignments on valid dates are accepted](../../app/tests/features/assignment-commitment.feature#L19)<br>✅ [Adding 1% on a day already allocated 100% is refused](../../app/tests/features/assignment-commitment.feature#L29)<br>✅ [Two 60% assignments sharing only their boundary day are refused](../../app/tests/features/assignment-commitment.feature#L39)<br>✅ [An assignment outside the employment dates is refused](../../app/tests/features/assignment-commitment.feature#L48)<br>✅ [An assignment outside the project dates is refused](../../app/tests/features/assignment-commitment.feature#L54)<br>✅ [Shortening employment so an assignment falls outside it is refused](../../app/tests/features/assignment-commitment.feature#L60)<br>✅ [Zero allocation is refused](../../app/tests/features/assignment-commitment.feature#L72)<br>✅ [An end before the start is refused](../../app/tests/features/assignment-commitment.feature#L78)<br>✅ [100% on one valid day is accepted](../../app/tests/features/assignment-commitment.feature#L84)<br>✅ [Only the project coordinator may assign](../../app/tests/features/assignment-commitment.feature#L90) |
| Client project match | ❌ missed | — |
| Configured contact role | ❌ missed | — |
| Employment interval | ❌ missed | — |
| Project interval | ❌ missed | — |
| Review interval | ❌ missed | — |

## Entity operations

| Requirement | State | Proven by |
|---|---|---|
| ClientContact · read | ❌ missed | — |
| ClientContact · create | ❌ missed | — |
| ClientContact · update | ❌ missed | — |
| Client · read | ❌ missed | — |
| Client · create | ❌ missed | — |
| Employee · read | ❌ missed | — |
| Employee · create | ❌ missed | — |
| Employee · update | ❌ missed | — |
| PerformanceReview · read | ❌ missed | — |
| PerformanceReview · create | ❌ missed | — |
| ProjectAssignment · read | ❌ missed | — |
| ProjectAssignment · create | ❌ missed | — |
| Project · read | ❌ missed | — |
| Project · create | ❌ missed | — |

## Features

| Requirement | State | Proven by |
|---|---|---|
| foreign-key-indexes | ❌ missed | — |
| optimistic-concurrency | ❌ missed | — |
| standard-errors | ❌ missed | — |
| storage-naming | ❌ missed | — |

## Code exercised by the tests

Not measured yet: no instrumented run of the backend left a coverage summary under `evidence/coverage/raw/`.
