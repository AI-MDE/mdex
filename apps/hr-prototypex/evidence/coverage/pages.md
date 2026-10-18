# Pages — built, and what they cover

Pages are not designed one by one: the application reports the pages it generated, in its page inventory (the `pages` of `evidence/built/inventory.json`), and what each covers. What the Specs want is that their entities, operations and use cases are on pages, and tested there. **Built**: the page's file exists and it reads the real API. **Tested**: a passing end-to-end scenario uses it, with a screenshot after each step. **Exercised**: the share of the frontend's code lines the tests ran.

| | Want | Have | % |
|---|---|---|---|
| Pages built (of those reported) | not reported | not reported | — |
| Entities on pages | 11 | not reported | — |
| Operations on pages | 27 | not reported | — |
| Use cases on pages | 6 | not reported | — |
| Pages tested | not reported | not reported | — |
| Operations tested through pages | 27 | 0 | 0% |
| Use cases walked in the browser | 6 | 0 | 0% |
| Frontend code exercised | 80% of its lines | not measured | — |

Current slice: capability **ad-hoc-case-activities**. Nothing is deferred: everything the Specs state is in scope. The application does not report its pages yet: until it does, no page, entity, operation or use case can be shown on a page.

## Entities

| Entity | On a page | Pages |
|---|---|---|
| ActivityComment | ❌ | — |
| Activity | ❌ | — |
| AssignmentRequest | ❌ | — |
| CaseObject | ❌ | — |
| Case | ❌ | — |
| ClientContact | ❌ | — |
| Client | ❌ | — |
| Employee | ❌ | — |
| PerformanceReview | ❌ | — |
| ProjectAssignment | ❌ | — |
| Project | ❌ | — |

## Operations

| Operation | On a page | Tested through a page |
|---|---|---|
| ActivityComment.read | ❌ | — |
| ActivityComment.create | ❌ | — |
| Activity.read | ❌ | — |
| Activity.create | ❌ | — |
| Activity.update | ❌ | — |
| AssignmentRequest.read | ❌ | — |
| AssignmentRequest.create | ❌ | — |
| AssignmentRequest.update | ❌ | — |
| CaseObject.read | ❌ | — |
| CaseObject.create | ❌ | — |
| Case.read | ❌ | — |
| Case.create | ❌ | — |
| Case.update | ❌ | — |
| ClientContact.read | ❌ | — |
| ClientContact.create | ❌ | — |
| ClientContact.update | ❌ | — |
| Client.read | ❌ | — |
| Client.create | ❌ | — |
| Employee.read | ❌ | — |
| Employee.create | ❌ | — |
| Employee.update | ❌ | — |
| PerformanceReview.read | ❌ | — |
| PerformanceReview.create | ❌ | — |
| ProjectAssignment.read | ❌ | — |
| ProjectAssignment.create | ❌ | — |
| Project.read | ❌ | — |
| Project.create | ❌ | — |

## Use cases

| Use case | On a page | Walked in the browser by |
|---|---|---|
| Coordinate case work | ❌ | — |
| Correct employee details | ❌ | — |
| Establish employee record | ❌ | — |
| Record performance discussion | ❌ | — |
| Assign employee to project | ❌ | — |
| Prepare client project | ❌ | — |

## Browser tests

Browser tests outside the end-to-end scenarios (a Playwright suite); tagged with a use case (`@<use-case>`), one walks it.

- ✅ Shared case work: create, link, edit, assign employee/contact, comment, complete, filter and reject stale edits (no use-case tag)
- ✅ Role dashboards expose measures, filtered records and the selected corrective action (no use-case tag)
- ✅ Dashboard loading errors never masquerade as empty or successful measures and retry recovers (no use-case tag)
- ✅ Every page opens and all five workflows are usable (no use-case tag)
- ✅ Refusal preserves input, role routes deny access, and mobile navigation fits (no use-case tag)

## Code exercised by the tests

Not measured yet: no instrumented run of the frontend left a coverage summary under `evidence/coverage/raw/`.
