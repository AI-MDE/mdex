# API — built and tested

Everything the server realizes, from the Specs. **Built**: the code for it exists. **Tested**: passing scenarios prove it through the API (a requirement a passing test proves is built). **Exercised**: the share of the backend's code lines the tests ran.

| | Want | Have | % |
|---|---|---|---|
| Requirements built | 24 | 5 | 21% |
| Requirements tested | 24 | 5 | 21% |
| Backend code exercised | 80% of its lines | not measured | — |

Nothing is deferred: everything the Specs state is in scope.

| Requirements | Want | Tested | Built, not tested | Failing | Deferred | Missed |
|---|---|---|---|---|---|---|
| Use cases | 5 | 5 | 0 | 0 | 0 | 0 |
| Business rules | 4 | 0 | 0 | 0 | 0 | 4 |
| Entity operations | 11 | 0 | 0 | 0 | 0 | 11 |
| Features | 4 | 0 | 0 | 0 | 0 | 4 |

## Use cases

| Requirement | State | Proven by |
|---|---|---|
| Correct employee details | ✅ tested | ✅ [All five business workflows execute through the browser and persist through the API](../../app/tests/runtime.feature#L14) |
| Establish employee record | ✅ tested | ✅ [All five business workflows execute through the browser and persist through the API](../../app/tests/runtime.feature#L14) |
| Record performance discussion | ✅ tested | ✅ [All five business workflows execute through the browser and persist through the API](../../app/tests/runtime.feature#L14) |
| Assign employee to project | ✅ tested | ✅ [All five business workflows execute through the browser and persist through the API](../../app/tests/runtime.feature#L14) |
| Prepare client project | ✅ tested | ✅ [All five business workflows execute through the browser and persist through the API](../../app/tests/runtime.feature#L14) |

## Business rules

| Requirement | State | Proven by |
|---|---|---|
| Assignment commitment | ❌ missed | — |
| Employment interval | ❌ missed | — |
| Project interval | ❌ missed | — |
| Review interval | ❌ missed | — |

## Entity operations

| Requirement | State | Proven by |
|---|---|---|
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
