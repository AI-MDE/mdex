# Feature checks

Each Check of the Features, proved as its route says: `check` by its steps over the facts, `test` by a tagged scenario, `lint` by a tagged lint rule, `ask` by the agent's recorded judgment (`mde check`).

## By check

| Check | Target | Result |
|---|---|---|
| `api-checks/api-requirements-built` | api | 🟡 partial: 9 of 37 requirements tested (24%) |
| `application-design-aspect-realization/features-known` | application-design | ✅ passed |
| `application-design-aspect-realization/features-allowed` | application-design | ✅ passed |
| `application-design-aspect-realization/features-realized` | application-design | ✅ passed |
| `application-design-aspect-realization/features-current-forms` | application-design | ✅ passed |
| `application-design-aspect-realization/features-proven` | application-design | ◻️ not-applicable: not applicable: the application has a backend |
| `complete-design-json/design-valid` | application-design | ✅ passed |
| `complete-design-json/design-complete` | application-design | ❌ failed: Employee.version is not designed; ClientContact.version is not designed |
| `complete-design-json/design-meaning` | application-design | ✅ passed |
| `complete-design-json/design-contributed` | application-design | ✅ passed |
| `complete-design-json/design-realizes` | application-design | ✅ passed |
| `complete-design-json/design-labels-states` | application-design | ✅ passed |
| `complete-design-json/design-use-cases` | application-design | ❌ failed: coordinate-case-work: operations WorkItem.read, WorkItem.create, WorkItem.update, WorkItem.tree, WorkItemType.read, Link.read, WorkItem.link, Employee.read, ClientContact.read, AssignmentType.read, Assignment.read, Assignment.assign, Assignment.unassign, WorkItem.reclassify, Comment.read, Comment.add, WorkItem.complete, but the use case invokes ; specs/design/authorization.json is not the one the use cases derive; run `mde authorization` |
| `design-in-catalog-terms/designs-use-catalog` | application-design | ✅ passed |
| `okf-compliance/okf-design` | application-design | ✅ passed: 2 files conform |
| `architecture-content/decisions-stated` | architecture | ✅ passed: 8 decisions stated |
| `architecture-content/decisions-audited` | architecture | 🟡 partial: 0 of 8 decisions audited: not audited yet; say `mde audit` to the agent (a sub-agent or a new session audits) |
| `architecture-diagrams/architecture-interaction-diagrams` | architecture | ✅ passed: 2 of 2 delivered |
| `architecture-resolve-selections-into-specs/overview-resolved` | architecture | ✅ passed: stack `mde-runtime`, 3 Targets |
| `okf-compliance/okf-architecture` | architecture | ✅ passed: 3 files conform |
| `business-requirements-abe/entity-placement` | business-requirements | ✅ passed: 7 entities placed |
| `business-requirements-business-rule/rule-ids` | business-requirements | ❌ failed: specs/requirements/capabilities/ad-hoc-work/business-rules/case-structure.md: linked from no entity's `## Rules`: the entities it governs link it; specs/requirements/capabilities/ad-hoc-work/business-rules/single-responsible.md: linked from no entity's `## Rules`: the entities it governs link it |
| `business-requirements-capability/overview-lists` | business-requirements | ✅ passed: 4 capabilities with their overview |
| `business-requirements-diagrams/requirements-diagrams-delivered` | business-requirements | 🟡 partial: Use-case behavior of coordinate-case-work is not delivered (specs/requirements/diagrams/use-cases/coordinate-case-work.md) |
| `business-requirements-domain/domain-written` | business-requirements | ✅ passed: Purpose and Scope written |
| `business-requirements-domain/links-resolve` | business-requirements | ✅ passed: 148 links resolve |
| `business-requirements-entity/entity-model` | business-requirements | ✅ passed: 7 entities well formed |
| `business-requirements-entity/operations-used` | business-requirements | ✅ passed: 10 of 10 operations invoked by a use case |
| `business-requirements-role/roles` | business-requirements | ✅ passed: 5 roles, each an actor |
| `business-requirements-use-case/use-case-references` | business-requirements | ✅ passed: 6 use cases reference real roles and operations |
| `business-requirements-use-case/use-cases-real` | business-requirements | ❌ failed: Coordinate case work invokes no entity operation |
| `okf-compliance/okf-requirements` | business-requirements | ✅ passed: 41 files conform |
| `dev-setup-readiness-logs/readiness-logs-present` | dev-setup | ❌ failed: env-check.log: missing `env-check.log`: nothing proves configuration resolved; db-connect.log: missing `db-connect.log`: nothing proves the database is reachable; smoke.log: missing `smoke.log`: nothing proves the smoke test passed; teardown.log: missing `teardown.log`: nothing proves what was started was stopped |
| `env-contract/env-declares-source` | dev-setup | ✅ passed: SERVER_SOURCE=runtime, API_BASE=/hrproto/api |
| `env-contract/config-declared` | dev-setup | ❌ failed: .env: `SERVER_SOURCE` is not listed in .env.example; .env: `API_PORT` is not listed in .env.example; .env: `API_BASE` is not listed in .env.example |
| `user-guide/guides-written` | documentation | 🟡 partial: the user-guide is not written yet (app/docs/user-guide.md); the admin-guide is not written yet (app/docs/admin-guide.md) |
| `runnable-migrate-seed/migrations-run` | persistence | ✅ passed: The last run passed |
| `runnable-migrate-seed/seed-covers-entities` | persistence | 🟡 partial: Empty: AssignmentRequest |
| `complete-design-json/design-storage` | persistence-design | ❌ failed: WorkItem: wi_work_item.created_at is timestamp with time zone, designed as timestamptz; WorkItem: wi_work_item.completed_at is timestamp with time zone, designed as timestamptz; WorkItem: wi_work_item.type_code is text, designed as uuid; Assignment: wi_assignment has no column assignee (assignee); Assignment: wi_assignment.assigned_at is timestamp with time zone, designed as timestamptz; and 25 more |
| `persistence-design-rules/database-matches-mapping` | persistence-design | ❌ failed: WorkItem: wi_work_item.created_at is timestamp with time zone, designed as timestamptz; WorkItem: wi_work_item.completed_at is timestamp with time zone, designed as timestamptz; WorkItem: wi_work_item.type_code is text, designed as uuid; Assignment: wi_assignment has no column assignee (assignee); Assignment: wi_assignment.assigned_at is timestamp with time zone, designed as timestamptz; and 25 more |
| `persistence-design-rules/physical-model-drawn` | persistence-design | 🟡 partial: Physical data model of all tables is not delivered (specs/design/diagrams/pdm.md) |
| `schema-from-entities/migration-per-entity` | persistence-design | ❌ failed: WorkItem: wi_work_item.created_at is timestamp with time zone, designed as timestamptz; WorkItem: wi_work_item.completed_at is timestamp with time zone, designed as timestamptz; WorkItem: wi_work_item.type_code is text, designed as uuid; Assignment: wi_assignment has no column assignee (assignee); Assignment: wi_assignment.assigned_at is timestamp with time zone, designed as timestamptz; and 25 more |
| `prototype/authorization-current` | prototype | ❌ failed: specs/design/authorization.json is not the one the use cases derive; run `mde authorization` |
| `app-runtime-scripts/roles-declared` | run-app | ✅ passed: 5 roles declared |
| `app-start-contract/start-logged` | run-app | ✅ passed: started; health names the application and its dependencies |
| `build-and-regression/build-log-present` | run-app | ✅ passed: not rebuilt: the sources are unchanged since the build at 2026-10-20T03:50:33.473Z · built shared model (app/dist, 2 files), frontend (app/frontend/dist, 93 files) |
| `build-and-regression/test-log-present` | run-app | ✅ passed: exit 0, 69.3s · 22 of 22 tests passed (api) · 5 of 5 tests passed (browser) · 22 of 22 scenarios passed (scenarios) |
| `capability-vertical-slices/slices-live` | server | ➖ missing: no backend source yet |
| `stack-conformant-source/stack-dependencies` | server | ➖ missing: no backend source yet |
| `coverage-threshold/backend-exercised` | testing | ➖ missing: not measured (want 80%) |
| `coverage-threshold/frontend-exercised` | testing | ➖ missing: not measured (want 80%) |
| `end-to-end-tests/page-operations-tested` | testing | ❌ failed: The application does not report its pages yet |
| `end-to-end-tests/screenshots-left` | testing | 🟡 partial: 0 screenshots from 0 scenarios |
| `end-to-end-tests/pages-tested` | testing | ❌ failed: The application does not report its pages yet |
| `readable-test-data/rules-proven` | testing | ❌ failed: 1 of 6 use cases have no scenario proving them: coordinate-case-work: tag a scenario `@coordinate-case-work`, or one for each of its operations; 7 of 10 business rules have no scenario (@rule:case-structure, @rule:client-project-match, @rule:configured-contact-role, @rule:employment-interval, @rule:project-interval, @rule:review-interval, @rule:single-responsible) |
| `readable-test-data/terms-verified` | testing | ◻️ not-applicable: not applicable: the application has a backend |
| `readable-test-data/storage-checked` | testing | ❌ failed: 0 of 7 entities read back from the database by a passing test; not yet: AssignmentRequest, ClientContact, Client, Employee, PerformanceReview, ProjectAssignment, Project |
| `test-scenarios/api-requirements-tested` | testing | ❌ failed: 9 of 37 requirements tested (24%) |
| `complete-design-json/design-pages` | ui-design | ❌ failed: the page cases is for WorkItem, which is not an entity; the page cases offers WorkItem.create, which is not an operation; the page case is for WorkItem, which is not an entity; the page case offers WorkItem.create, which is not an operation; the page case offers WorkItem.update, which is not an operation; and 8 more |
| `ui-design-navigation-diagram/navigation-drawn` | ui-design | ✅ passed: 1 of 1 delivered |
| `ui-design-operation-coverage/use-cases-proven` | ui-design | ❌ failed: 1 of 6 use cases have no scenario proving them: coordinate-case-work: tag a scenario `@coordinate-case-work`, or one for each of its operations; 7 of 10 business rules have no scenario (@rule:case-structure, @rule:client-project-match, @rule:configured-contact-role, @rule:employment-interval, @rule:project-interval, @rule:review-interval, @rule:single-responsible) |
| `ui-design-the-page-set/page-set-recorded` | ui-design |  present: recorded in specs/design/page-set.md |
| `web-ui-checks/pages-built` | web-ui | ❌ failed: The application does not report its pages yet |
| `web-ui-checks/specs-on-pages` | web-ui | ❌ failed: The application does not report its pages yet |

## By test

| Check | Target | Result |
|---|---|---|
| `api-checks/endpoints-live` | api | ➖ missing: no scenario is tagged `@feature:api-checks/endpoints-live` |
| `business-rule-responses/rule-identified` | api | ➖ missing: no scenario is tagged `@feature:business-rule-responses/rule-identified` |
| `end-to-end-tests/use-cases-walked` | evidence | ➖ missing: no scenario is tagged `@feature:end-to-end-tests/use-cases-walked` |
| `contract-and-failure-tests/failure-tests-run` | integration | ➖ missing: no scenario is tagged `@feature:contract-and-failure-tests/failure-tests-run` |
| `runnable-migrate-seed/fresh-clone-starts` | persistence | ➖ missing: no scenario is tagged `@feature:runnable-migrate-seed/fresh-clone-starts` |
| `app-start-contract/one-command-start` | run-app | ✅ passed: 1 of 1 scenarios tagged `@feature:app-start-contract/one-command-start` pass |
| `required-operation-ui-coverage/rendered-operations-performed` | testing | ➖ missing: no scenario is tagged `@feature:required-operation-ui-coverage/rendered-operations-performed` |

## By lint

| Check | Target | Result |
|---|---|---|
| `capability-api-boundary/every-operation-routed` | api | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `application-design-aspect-realization/features-marked` | application-design | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `engineering-for-reuse/model-declared-once` | application-design | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `env-contract/no-config-in-source` | dev-setup | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `env-contract/frontend-reads-own-api` | dev-setup | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `install-dev/imports-declared` | dev-setup | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `base-path-routing/base-from-config` | run-app | ➖ missing: no lint report (evidence/tests/lint.sarif): `mde:lint` writes it |
| `capability-vertical-slices/layers-kept` | server | ➖ missing: no backend source yet |
| `engineering-for-reuse/features-implemented-once` | server | ➖ missing: no backend source yet |
| `logging/one-logger` | server | ➖ missing: no backend source yet |
| `source-trace-header/operations-marked` | server | ➖ missing: no backend source yet |
| `stack-conformant-source/no-placeholders` | server | ➖ missing: no backend source yet |

## By ask

| Check | Target | Result |
|---|---|---|
| `openapi-contract/openapi-generated` | api | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `production-runtime/runtime-exercised` | deployment | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `dev-setup-readiness-logs/checks-ran-after-connect` | dev-setup | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `code-coverage-matrix/coverage-instrumented` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `end-to-end-tests/e2e-report-generated` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `evidence-architecture-audit/audits-counted` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `evidence-attachment/package-identifies-goal` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `evidence-attachment/evidence-only-linked` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `evidence-test-coverage/requirements-listed` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `use-case-execution-report/reports-current` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `use-case-execution-report/not-run-shown` | evidence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `method-change-checks/references-resolve` | method-change | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `method-internal-consistency/types-shape-only` | method-change | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `method-internal-consistency/version-bumped` | method-change | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `semantic-references/references-resolve` | method-change | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `persistence-checks/db-report-present` | persistence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `persistence-integration-test/schema-dump-complete` | persistence | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `captured-command-output/output-captured` | testing | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `coverage-threshold/coverage-real` | testing | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `gherkin-traceability/scenarios-traced` | testing | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `static-vs-executable-classification/unexecuted-visible` | testing | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `testing-running-the-tests/commands-recorded` | testing | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |
| `ui-screenshots/screenshots-captured` | testing | ➖ missing: not answered yet: the agent records its judgment, with its reasons, in evidence/checks/answers.json |

**Unproved** (no route yet): 0.
