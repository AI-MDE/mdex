---
type: status
---

# Status

## Stage

Full-stack prototype completed and running; ready for the user's review of the Goal.

## Approved

- 2026-10-14: User said mde proceed at the full-stack checkpoint, approving architecture, 14-route page set and design together and authorizing the build. At approval business-requirements was completed with passing loop checks, but no post-completion verified stamp or audit; run-app was not started.

- 2026-10-14: User selected Prototype and retained nest-carbon.
- 2026-10-14: `mde proceed` accepted the proposed Prototype Targets and conceptual draft. At approval, no Target was completed, verified since completion or audited; targeted verification was Partial solely because no Target was started. Recorded business-requirements and run-app, leaving other formal stack Targets out. This is progression from the recorded state, not a retroactive verification pass or waiver.

## Progress

- Implemented the approved 14 routes with React, Carbon and Vite, backed by a NestJS API and PostgreSQL. All five use cases were exercised in the browser: establish employee, correct details, record performance discussion, prepare client project and assign employee.
- Added versioned SQL migrations, connected fictional seed records, generated role grants enforced by server-side demo sessions, and employee-row locking for allocation and employment updates. Duplicate identifiers, invalid dates, missing records and unauthorized operations return explicit errors.
- Root runtime commands delegate to App. Startup creates a missing database, migrates, seeds without overwriting existing data, starts the application, logs health and restarts only its own recorded process. An unrelated occupied port is refused without killing it. The Docker database persists across application restarts.
- Preserved the workspace's updated HR-Prototype name. Existing root Workbench and web ports were retained; the API port/base were aligned with the approved single-server architecture. The app is running at http://127.0.0.1:5173/hrproto/.
- Upgraded the test runner after its dependency audit reported advisories; the subsequent npm install audit reported zero vulnerabilities. Fixed Carbon font paths so fonts are bundled locally.

## Verification

- Dependencies installed through mde:install; Playwright Chromium installed. Build typechecked both tiers and produced backend and frontend assets.
- First startup created the absent default PostgreSQL database. The executable runtime test additionally starts from a separate absent database, verifies seeded records and health, restarts the application, verifies a changed owned PID and unchanged seed count, and checks unrelated-port refusal. It removes only its disposable database and restores the normal running application.
- Latest `mde verify --current` on 2026-10-15: **Passed**, exit 0. Both build parts passed; all four run-app evidence rows and six named Checks passed.
- Five API/runtime tests passed, including persisted CRUD workflows, concurrent allocation, inclusive boundaries, invalid employment changes, error/access behavior, migration/index checks and startup. Two browser tests passed, visiting all 14 routes and completing all five workflows, with refusal/input retention, forbidden routes and mobile width checked. Test-created records are removed by the suites.
- Inspected desktop overview, project profile and mobile screenshots in evidence/tests/screenshots. No clipping or horizontal overflow in the inspected views.
- Initial targeted verification was Partial because the Method only associates named Check scenarios through Cucumber results. Added `app/scripts/test.mjs`, which executes the actual Vitest and Playwright suites and derives `evidence/checks/runtime-scenarios.json` strictly from current executable results and captured logs. It refuses missing/stale/failed results. Rerunning current verification then passed; no Check was weakened or waived.
- `git diff --check` passed. Root .env, dependencies, generated build folders and process logs are ignored by Git. No credential was committed.
- business-requirements and run-app are completed for this Prototype Goal. No full Evidence Package or audit was requested/performed; post-completion verified/audited stamps remain absent. Only the verification tool generated its diagnostic reports; the agent did not edit Evidence Package files.

## Limitations

This is a loopback-only demonstration with fictional data and a role selector, not production identity authentication. Payroll, leave, recruiting, billing, review approvals/scoring, deletion/cancellation, audit history, manager-specific record access and concurrent-edit conflict UI remain outside the accepted slice. Assignment and employment invariants are nevertheless protected by database transactions. Upstream Carbon Sass emits deprecation warnings, but compilation succeeds.

## Next

The user can review the running prototype and judge whether the Goal is achieved. Keep it running for that review; make requested corrections in their owning Specs and App, and verify again. Do not infer acceptance of the finished Goal or introduce release/deployment work.

## Method update ? 2026-10-15

Method 0.3.115 -> 0.3.120 installed with `mde update-app`: 24 upstream files updated, two added; no merge conflicts or saved upstream copies. Tool commit: e35637a. No application-specific Method edits needed merging.

- 0.3.116: runtime-only data-source changes do not apply to this approved full-stack implementation. The frontend calls its own API and configuration already declares SERVER_SOURCE=api.
- 0.3.117: retained the full-stack prototype because the user explicitly approved the NestJS/React/Carbon/PostgreSQL build checkpoint, beyond merely retaining a stack. No backend removal or runtime migration is required.
- 0.3.118: new formal UI-design coverage, role Critical Success Factors and dashboards conflict with the previously approved Target selection and dashboard exclusion. Recorded an open Question and requested the user's decision; Goal and Target selection remain unchanged pending that decision.
- 0.3.119: all five entity Specs now declare display labels matching the existing application: employee number/name, client code/name, project code/name, review period dates, assignment responsibility/start date. Review periods identify discussions within their employee context; no technical identifiers are used as labels. No schema or application change needed.
- 0.3.120: existing use cases are grandfathered. They were not changed in this update; use the enhanced form when next editing them.

Verification: `mde verify --current` and `mde verify --target business-requirements` both Passed. All 11 requirements rows and nine named Checks passed. Specs-only verification skipped builds/tests as designed; the application code was unchanged. Completed the separate entity-Feature update scope without rewriting earlier completion history. No full Evidence Package or audit was produced.

Method reconciled to 0.3.120, with the 0.3.118 Target expansion explicitly pending the open Question in questions.md. This records review of every entry, not completion of the pending scope decision. Prior application work remains uncommitted; the update tool committed only its Method changes.

## Independent audit and full verification — 2026-10-15 local

The independent auditor completed the supplied historical scope: business-requirements (`*` and `feature:business-requirements-entity`) and run-app (`*`). Reports are in [business requirements audit](../../evidence/audit/business-requirements.md) and [run-app audit](../../evidence/audit/run-app.md). All three completed records were stamped audited at 2026-10-16T01:52:40Z. This supersedes earlier statements above that no audit or full Evidence Package had been produced.

- business-requirements: **20 genuine, 0 fake, 4 not-exercised**. Unexercised concerns: absent events/workflows, grandfathered enhanced use cases, and the role success factor/dashboard expansion unresolved in the source scope inspected at audit start.
- run-app: **5 genuine, 1 fake, 2 not-exercised**. [F-001](findings.md#f-001) is open: Vite and the backend require the same port, so the development proxy cannot run alongside the backend. Severity is medium in the audit and non-blocking for review of the built local prototype. Reverse-proxy/Apache parity and an independent interactive browser walkthrough were not exercised; browser-tool inventory had no available surface. Direct HTTP base/deep-link routing, authenticated employee read-back, health and owned restart were exercised. Audit made no application or Spec fixes.
- No architecture, server, web-ui or other left-out Target was audited. Newly selected ui-design and prototype records are not started and were not part of the supplied audit scope.

Full `mde verify` completed at **2026-10-16T01:54:05.634Z**, exit **0**, using CLI 0.3.190. The tool regenerated the [Evidence Package](../../evidence/README.md); the auditor did not edit it. Both build tiers passed; all **5 API/runtime and 2 browser tests passed**. Requirements' nine named Checks passed. The package verdict is **Partial**, not Passed: it counts both reports (**25 genuine, 1 fake, 6 not exercised**) and grades the business-requirements audit as 20/24 genuine. Audit and script verification are separate outcomes; the runtime finding remains open despite tests passing.

During this audit, Goal/Targets changed concurrently to the Method 0.3.118 selection (business-requirements, ui-design, prototype), with run-app explicitly left out while retaining its completed history. Those changes were not made by the auditor and were preserved. Thus the final package grades the current Goal, while the supplied audit also judges historical run-app. The historical requirements audit does not claim coverage of newly adopted expansion work; reconcile the still-open Question and scope notes before auditing that work.

The verifier also printed broader diagnostic failures outside the completed selected requirements Target: two design operation-name case mismatches, PerformanceReview storage/schema disagreement, untagged use-case/rule scenarios, and development-setup configuration/readiness gaps; it reported incomplete physical-model/server evidence. These are visible in generated checks, not fixes authorized by this audit. `git diff --check` found no whitespace errors. Next: user review of F-001, the unexercised concerns and current Target scope; then authorize any repair or expansion work. The built prototype remains running.

## Role CSFs and dashboards - 2026-10-16 UTC

User requested role CSF fixes and dashboards, resolving the prior expansion question and superseding the dashboard exclusion. Existing full-stack technology and adopted Targets are retained. Added a new role-success-factors scope under requirements and UI design, preserving historical dates.

- All three roles now define three factors each, their measured populations/periods, targets, trouble thresholds and corrective use cases. HR measures active-record identity, contact and job-title completeness; managers measure recent discussions, strengths and development documentation; coordinators measure assignment presence for current delivery and starts in 1-7 / 8-30 days. The 90-day discussion/grace window, staffing horizons and 100% targets remain explicit prototype defaults in Questions, not approved organizational policy.
- Home is the selected role's dashboard, with live authorized data, target/current values, text statuses, explicit empty populations, refresh and existing workflow launchers. Attention filters lead to the exact affected employee/project and preselected corrective workflow. Other-role/unknown filters are refused. Source page set, navigation and scope notes are current. No fabricated trend or staffing-sufficiency claim.
- `npm run mde:build` passed both TypeScript tiers and frontend build. `npm run mde:test` passed all 13 tests: 5 API/runtime, 4 dashboard boundary/measure tests, 4 browser tests. Browser checks exercised all three dashboards, role switching, filtered drill-down and exact employee preselection, empty results, cross-role filter refusal, failed loading/retry and mobile overflow, plus all five existing workflows. Runtime tests restored the normal healthy app after disposable-database checks.
- Inspected desktop manager and mobile coordinator screenshots in evidence/tests/screenshots; panels and actions fit without clipping. `git diff --check` passed. Existing Carbon Sass deprecation warnings remain non-fatal.
- Ran `mde verify --current` twice. Business requirements Passed both times; the requirements role-success-factors scope is completed. UI design remains Partial: page set/navigation passed, but `ui-design-operation-coverage/use-cases-proven` stayed not-run after one traceability repair, despite the diagnostic recognizing all five use cases. Recorded blocking [F-002](findings.md#f-002) and stopped per the Method; UI scope remains in progress. No audit or full Evidence Package refresh was requested for this refinement, and prior audit reports do not cover these changes.

The dashboards are running at http://127.0.0.1:5173/hrproto/. Review the provisional policy defaults and F-002; do not treat the UI Target or whole Goal as fully verified. F-001 remains separate and unchanged.

## Complete design in JSON - 2026-10-16 UTC

On branch `design-json`, applied the local Method change `0.3.120+design-json.1` (design only; no requirement, migration, or code changed).

- Regenerated the three capability designs as the complete, concrete design: `employee-records`, `performance-management`, and `project-assignments` `design.json` now hold every entity as stored (5 entities: tables, columns, types, keys, checks, foreign keys, labels), every operation as carried out (inputs, outputs, locks, the rules enforced with where and the refusal, failures, and a reason where a choice needs one), all 5 use cases, and all 14 pages of the page set. Each element links the requirement it realizes.
- Kept the existing decisions: the unique columns, the Employee locks on Employee update and assignment creation, the storage names (as the migration has them), and the page-set pages. The Entity Design Markdown files were moved into the designs' `operations` and deleted.
- `mde authorization`: unchanged from the 5 use cases.
- Checked: each design against `capability-design.schema.json`; every attribute, to-one relationship, operation, Display label, use case (actors and invoked operations), and page-set page against the requirements, and every link; the Design check (tools 0.3.191): no problems; the Schema check against the database: 5 entities agree.
- Findings F-003 (two stale labels and two operation names in the previous designs, resolved) and F-004 (inline business rules have no id to link to, open).

## Feature checks written as steps - 2026-10-16 UTC

Method `0.3.120+design-json.2` (local, as MDE 0.3.123): the seven Complete design in JSON Checks are tagged with their Target and route and written as steps. `mde check` (tools 0.3.192): 7 run, 7 passed (application-design 5, persistence-design 1 against the database, ui-design 1); 89 other Checks have no route yet. Report: `evidence/checks/feature-checks.md`. `mde verify` runs them too, as application-design's `feature-checks` row, which this Goal leaves out, so it is not graded here.

## Design, Features, Use cases, and Schema measured by the Features' checks - 2026-10-16 UTC

Method `0.3.120+design-json.3` (local, as MDE 0.3.124), tools 0.3.193. `mde check`: 14 checks run, 13 passed, 1 not applicable (`features-proven`: no backend detected, F-005); 1 Check proved by lint, 87 without a route yet. The old Design, Features, Schema, and Use cases checks agreed with these on this application before they were removed from the tools.

## Every Check routed, every Evidence row from the Features' checks - 2026-10-16 UTC

Method `0.3.120+design-json.4` (local, as MDE 0.3.125), tools 0.3.194. `mde check`: 104 Checks (62 check, 12 lint, 7 test, 23 ask), none unproved: 39 passed, 5 partial, 47 missing, 10 failed, 2 not applicable. The missing are mostly the 23 `ask` Checks (no judgment recorded yet in `evidence/checks/answers.json`) and the 12 `lint` Checks (this application declares no `mde:lint` and writes no `evidence/tests/lint.sarif`). The failed are the gaps the Evidence already showed: business rules without `@rule:` scenarios, entities whose writes no test reads back, readiness logs, `.env` keys not in `.env.example`, pages not reported. Next for this application: an `mde:lint` script with rules tagged `mde:<check>`, and the `ask` judgments.

## Independent role-success-factors audit - 2026-10-16 UTC

Audited only completed business-requirements `feature:role-success-factors`: **2 genuine, 0 fake, 1 not-exercised**. The source measures, thresholds, modeled fields and corrective use cases are coherent. The dashboard page mapping is explicit, but live panels and drill-down could not be independently exercised because the browser/computer inventory exposed no surfaces. No new Finding or application/requirements fix. Report: [business requirements audit](../../evidence/audit/business-requirements.md); the earlier report is preserved as linked history, not re-audited. Only this scope's audited stamp changed. UI-design, prototype, run-app and other Targets were not audited. Full verification is delegated to the parent agent after this report to avoid concurrent tests/restarts; its result must be recorded separately.

## Official Method reconciliation - 2026-10-16

Updated local Method 0.3.120+design-json.4 to official 0.3.125 with tools 0.3.195. The update found only CHANGELOG.md and VERSION.md needing reconciliation; the local preview entries described the same upstream design/check changes. Accepted official entries/version while retaining the local migration history above and the already-generated concrete capability designs. No deliberate application-specific Method behavior was discarded. The repeat update reported Already up to date and removed the resolved merge report/saved copies. The initial automatic commit failed; the repeat committed tracking metadata as 2d1bbb8. Concurrent commits ad9fbe9 and d4419bc subsequently captured the project changes and were preserved.

Reviewed all five entries after the prior reconciled version 0.3.120:

- 0.3.121: implemented external-server login provisioning in app/scripts/database.mjs. Optional DB_ADMIN_USER/DB_ADMIN_PASSWORD are documented empty in .env.example. Missing logins get LOGIN/CREATEDB and own newly created databases. Existing roles/passwords/database ownership are preserved. Normal migration/runtime connections retain DB_USER. Missing-admin diagnostics provide SQL with a password placeholder, never the actual secret.
- 0.3.122: the prior local migration already produced all three concrete JSON designs (5 entities, 5 use cases, 14 pages) and removed retired Entity Design Markdown. Retained those decisions; no regeneration or model change was necessary. Existing F-004 records inline-rule anchor ambiguity.
- 0.3.123: retained the already-adopted step vocabulary and target routing; the installed tools meet the required version.
- 0.3.124: mde check passes complete-design validation/completeness/references/labels/use cases and catalog checks. Existing backend detection issue F-005 remains; no directory renaming to satisfy a false applicability result.
- 0.3.125: checked new routes against the selected Goal. Selected business-requirements, ui-design and prototype Checks use check routes; none requires lint or ask. Missing lint SARIF and ask answers in the broad diagnostics belong to left-out Targets; this update does not silently select those Targets or manufacture judgments. The UI operation-coverage step additionally checks business-rule tags, which remain absent (F-002). mde check reports design-pages Passed while mde verify --current calls it not-run, also a result-mapping discrepancy to resolve.

Initial regression after the provisioning change passed all 14 executable tests (10 Vitest, 4 Playwright). A disposable external-login/database test proved authentication, CREATEDB, ownership, password escaping, no-admin guidance, repeat safety and preservation of an existing password; it removed only its generated fixtures. Normal runtime tests preserved/restored the application database. Full verification and the requested independent CSF audit follow below.

Method reconciled to 0.3.125. This records review of every change, not a claim that all Targets pass. Goal, Strategy, selected Targets and policy defaults were preserved. Existing findings remain open pending their checks or review.

## Full verification after update and CSF audit - 2026-10-16

User requested `mde verify` during reconciliation. Final full run completed at 2026-10-16T23:33:11.395Z, tools 0.3.195, exit 0, verdict **Partial**, not Passed. Only the verifier wrote evidence/README.md and evidence/package.json.

- Both builds passed; all 14 executable tests passed (10 Vitest API/runtime/measure/provisioning tests and 4 Playwright browser tests). Health confirmed the normal HR-Prototype database/application healthy. git diff --check passed.
- Independent audit of completed business-requirements / role-success-factors: 2 genuine, 0 fake, 1 not-exercised. It could not independently drive dashboards because its browser inventory was empty. Old requirements audit is preserved as linked history; historical run-app audit remains separate (5 genuine, 1 fake, 2 not-exercised). Final package correctly counts the two current report files as 7 genuine, 1 fake, 3 not-exercised. This is not a new audit of run-app or a full re-audit of old requirements.
- The first full run loaded the prior report before the auditor saved; the post-audit run then picked historical numeric counts from prose in the current report. The auditor removed only that duplicate numeric summary, retaining its history link and judgments. The final rerun now counts the current scoped summary correctly.
- Broad diagnostics: 42 of 104 Checks hold, 9 failed, 5 partial, 45 missing, 2 not applicable, 0 unrouted. Requirements' measured rows pass, but the named use-cases-real Check is still not-run in the package despite passing in feature-checks. UI design remains in progress, with design-pages and operation coverage also shown not-run. F-002 records the mapping discrepancy plus missing rule-tag coverage; no repeated-failure workaround, waiver or completion stamp was applied.
- Broad diagnostics also identify the absent physical data-model diagram (14/15 diagrams), readiness logs, page inventory, database readback traces and untagged rules. These primarily belong to left-out Targets and are not silently adopted as new Goal scope. No lint/ask results were invented for those Targets. Existing F-001, F-004 and F-005 remain as documented.

Method update is reconciled to 0.3.125; requested verification and scoped audit are finished with the above limitations. The running prototype remains available. Resolve/review F-002 and independently exercise the CSF dashboard concern before claiming complete verification; the Goal is not marked achieved.

## Official Method reconciliation - 2026-10-17

Method files moved from the local 0.3.135 copy to the installed official 0.3.134. The last recorded reconciliation was 0.3.125. `mde update-app` updated four upstream files; merged CHANGELOG.md by adding the missing official 0.3.132-0.3.134 entries and metamodel/index.md by replacing its stale App Class link with Entity Class. Neither conflict contained deliberate application behavior to preserve. Kept the existing design regeneration, Entity Class and dual-source runtime implementation. A second update reported Already up to date and removed the resolved reports/copies.

Reviewed each change since 0.3.125:

- 0.3.126: verification and audit are separate. This update ran verification only; existing audits remain historical.
- 0.3.127: the previously regenerated designs already carry compiled meaning and rules. Schema, completeness, meaning, references, labels and use-case checks pass. Authorization includes role metadata and is current with five use cases.
- 0.3.128: assignment-commitment is designed on ProjectAssignment in project-assignments, where it is evaluated.
- 0.3.129-0.3.131: existing designs retain executable conditions/uniqueness rules and the ProjectAssignment Entity Class for the cross-record allocation rule. Updated the stale concept index link; no business rule or implementation was removed.
- 0.3.132: retained frontend/src/data.ts as the single module for API/runtime access, with config.json selecting the source at startup. Added a dedicated mde:test:ui command and made the dashboard error/retry scenario intercept both sources' employee endpoints. The full regression remains an API/PostgreSQL suite; the UI suite runs on either source.
- 0.3.133: existing runtime calls already use /api/<Entity>, not /data routes.
- 0.3.134: existing startup already launches the separate runtime, with JSON/PostgreSQL selected by configuration. Added the optional MDE_RUNTIME_URL and MDE_PROJECT settings to .env.example and documented startup, storage and logs. The configuration declaration check now passes. Private .env was not edited.

Verification: repeated mde verify --current remains Partial under existing F-002. Targeted business-requirements is Partial because use-cases-real is reported not-run despite its routed check passing. Targeted application-design says Not kept, preserving the approved Goal. Targeted prototype also reports authorization-current not-run despite its routed check and direct authorization check passing. Recorded this mapping discrepancy in F-002; no check was weakened and no completion/verification stamps were manufactured.

The initial runtime-mode full suite passed 5 unit/provisioning tests and 3 browser tests, skipped 5 API tests after its API-only session setup failed, and failed the browser error-injection scenario because it intercepted only the API path. Corrected that scenario for both paths. Explicit API-mode regression then passed both builds and all 14 tests (10 Vitest, 4 browser). Restored the original runtime/PostgreSQL source and confirmed healthy startup on http://127.0.0.1:5173/hrproto/; runtime browser verification follows below. The API-mode override was process-local.

Method reconciled to 0.3.134. Goal, Strategy, selected Targets, business policy and existing application data were preserved. Reconciliation records review of all entries, not a claim that the known verification gaps are resolved. No new audit or full Evidence Package was requested or produced.

Final runtime check: mde verify --target prototype rebuilt successfully and ran only the UI suite; all four browser tests passed against the restored runtime/PostgreSQL source, including all five workflows and the repaired error/retry scenario. Its summary also displays the retained prior API result; those 10 tests were executed in the separate API run, not rerun in runtime mode. Prototype verdict remains Partial due to the authorization result mapping in F-002. Source/configuration edits pass git diff --check. No Goal achievement is claimed.

## Display labels - 2026-10-17

Applied the user's record-recognition rule in the Domain: every entity has a business-facing Display label, never a technical id; codes need actual user recognition, and a missing recognizable attribute requires a model addition. Employee now uses fullName; Client and Project use name, replacing code-prefixed labels without removing their business reference fields. Updated the owning requirements, the derived capability designs and the shared application model together. PerformanceReview retains its review period in employee context; ProjectAssignment retains responsibility and start date. Each already has a meaningful label, so no artificial title or database migration was added.

Ran mde verify --current after changes and targeted requirements verification. Entity-model and compiled design-label/schema/meaning checks pass. Overall verification remains Partial under existing F-002 (named use-cases-real, design-pages, operation coverage and prototype authorization mapping); no completion stamp or waiver was added. Build/browser result is recorded below.

Final label verification: both builds and all four runtime browser tests pass. The first browser run found a stale code-based test locator (Open NORTH); changed it to the exact business label Open Northstar Studio, then reran successfully. Removed only the identified failed-run fixture BROWSER-1792230407395 and its related test records. Restarted the app and read its live model: Employee=fullName, Client=name, Project=name, PerformanceReview=periodStart/periodEnd, ProjectAssignment=responsibility/startDate. The API test count in the verifier summary is retained from the prior run; this change ran the UI suite. Existing F-002 still prevents an overall Passed verdict. git diff --check passes.

## Remove business-code fields - 2026-10-17

User explicitly confirmed removal of employee number, client code and project code from the model, UI and database, extending the previous label-only change. Removed their attributes, three uniqueness rules, operation inputs, page fields and design constraints; updated the affected use cases and diagrams, seed/live JSON data, shared model, client-registration form and HR name-completeness measure. Names remain non-unique; record UUIDs still identify relationships. The UI no longer offers code inputs or code-based duplicate warnings.

Added and applied 002_remove_business_codes.sql to drop the three PostgreSQL columns (and their dependent uniqueness constraints). Compared every record in all five tables before and after, excluding only the retired fields: all remaining values and relationships were identical. Original migration 001 remains immutable migration history; a fresh database applies both migrations. Tests assert that the final schema has none of these columns and that a second employee with the same name can be created with a distinct UUID.

Both builds passed. API-mode regression passed all 14 tests (10 Vitest including fresh database startup, migrations, seed, persistence and dashboard checks; four browser tests). Browser workflows explicitly assert the absence of all three inputs and register a new client with only its name. Restored the original runtime/PostgreSQL mode without editing private configuration; its live model confirms the fields are absent and labels remain fullName/name/name. Current and targeted requirements verification retain the existing F-002 Partial verdict; entity-model, four remaining business rules, compiled-design completeness/meaning/labels and database storage agreement pass. No check was waived or manually marked verified. Runtime browser result follows below.

Final removal check: both builds and all four runtime/PostgreSQL browser tests passed. The retired fields are absent from the live model and migrated database. The original runtime mode is healthy. Existing F-002 remains the only selected-Target verification limitation reported here.

## Employee optimistic locking - 2026-10-17

User requested optimistic locking for Employee. Applied the Method `optimistic-concurrency` Feature to the Employee requirement and capability design. The MDE runtime now contributes a generated numeric `version` attribute and rejects stale writes with a conflict. The full-stack API carries the same token: Employee creation starts at version 1, a successful update increments it, and an update with the version read before another update returns 409 `conflict` with rule `optimistic-concurrency` and writes nothing. The edit form carries the version invisibly; users do not edit it.

Added migration 003_employee_optimistic_lock.sql so existing databases gain `employees.version` without changing records. The earlier code-removal migration remains immutable; fresh databases apply both in order. API tests cover initial version, increment, stale rejection and the unchanged assignment rules. The runtime model was validated directly: Employee exposes the optimistic-concurrency feature and generated version attribute.

Verification: rebuilt successfully; all 10 Vitest API tests and all 4 Playwright browser tests passed. Targeted business-requirements and current verification pass their applicable checks but remain Partial on the existing F-002 result-mapping gaps. `git diff --check` passes. The running source is runtime/PostgreSQL mode.

## Client contacts - 2026-10-17

Added the ClientContact entity to the project-assignments capability. Contacts carry a recognizable name, work email, client and project references, and a configurable role enum. HR Administrators can list active roles and add role options through the protected contact-roles API; contact writes validate that the project belongs to the client and that the role is active. ClientContact updates carry optimistic-concurrency version tokens and reject stale writes.

Updated requirements, capability design, authorization, shared model, database migration, and the project preparation use case. Added migration 004 with the role configuration table, initial role options, foreign keys, and indexes. `mde:build`, migration, `mde check`, targeted business-requirements verification, and `mde verify --current` were run. Requirements verification passes; current verification remains Partial under the existing F-002/UI evidence gaps. The existing API test suite still reports its pre-existing session-status mismatch (expected 201, received 200); no unrelated test behavior was changed. `git diff --check` passes.

## Requested full verification - 2026-10-17 (tools 0.3.212)

Result: **Partial; regression failed**, not verified. Full `mde verify` ran twice and alone wrote the Evidence Package. Build passed on both runs. The first run passed 5 unit/provisioning tests, 4 browser tests and 20 rule scenario executions but the adapter exited 1 because its required startup assertion had been deleted during the runtime migration.

Restored a real startup integration test and included it in Vitest. Updated the workflow adapter to use the existing browser test's direct PostgreSQL readback instead of the deleted API persistence test; no startup requirement was removed. Ran `mde verify --current`: Partial under the repeated F-002 mapping/coverage gaps. Final full verification passed the build, 5 of 6 unit/integration tests and all 20 rule scenario executions; startup failed. Four browser tests passed, but health identifies their running server as the separate samples/HR-Prototype workspace, so they do **not** prove this checkout's frontend. F-007 records the occupied ports and provenance limitation; startup refused the unowned process and it remains healthy. Stopped after the repair rerun, as required for repeated failures.

F-006 records the substantive missing client-contact UI/actions behind design-pages, distinct from its not-run package mapping. Five business-rule scenario tags are still missing (F-002). Broad diagnostics include contact-role requirement/design disagreement, generated version columns reported outside the design, legacy private configuration names absent from .env.example, missing page/storage evidence and physical model. These diagnostics do not silently select left-out Targets or waive selected checks.

No new audit ran. The package retains the 2026-10-16 historical audit reports (7 genuine, 1 fake, 3 not exercised); they do not audit these changes. No Target was manually completed or verified, and the Goal is not marked achieved. `git diff --check` passed. Recommended next work: isolate this checkout's runtime/browser ports (F-007), implement contact maintenance (F-006), then resolve the existing coverage/mapping finding F-002 and rerun verification.

## Local assignment approval workflow - 2026-10-17

Implemented the requested local workflow with one `AssignmentRequest` entity and migration 005. Employee and manager decisions run independently; client approval unlocks only after both are approved. The handler enforces assigned identities, required comments, immutable submitted terms, optimistic version checks, append-only history, cancellation, reference/date validation, capacity recheck, and atomic creation of one `ProjectAssignment` on final confirmation. Added the `/requests` UI, role-aware navigation, requirements/design diagrams, authorization, seed contact data, and focused API/browser coverage.

Validation: `npm run mde:test` passed 22 API tests, 4 browser tests, and 18 scenarios. The final `mde verify --current` also passed build and all tests, but remains **Partial** because the selected Target is still in progress and the existing package-wide F-002/UI evidence gaps remain. No completion or verification stamp was manufactured.


## Ad-hoc case activities — 2026-10-18 UTC

User requested the discussed ad-hoc workflow in `mdex/apps/hr-prototypex`. Implemented Case, CaseObject, Activity and ActivityComment requirements and their compiled capability design, runtime Entity Class rules, grants, React/Carbon screens, related-record entry points and SQL migration 006. Cases can link multiple existing business objects. Activities can be unassigned or assigned to one Employee or ClientContact, edited, completed once, and commented on. Type is optional text, default Task. Creation and comment author/date come from the runtime's audit feature; processedAt is recorded by the server on completion and preserved on later edits. Case and activity writes use optimistic versions. Comments and object links are append-only. No notifications or predefined process execution are introduced.

Main advanced during implementation with assignment approvals and the runtime refactor. Integrated against commit `4dc3c61547f45306ae4171ebd71365875a35f0de`, preserving those changes and selecting the next SQL migration number. Corrected the regression command's runtime scenario-runner path to `dist/testing/cli.js`, matching the refactored package. New work records are started; none is marked formally verified or completed.

Validation on the integrated source:

- Runtime build and application typechecks/production build passed. Carbon Sass emits existing deprecation warnings. The compiled model loads with 11 entities.
- Direct HTTP regression passed against an isolated, persistent JSON runtime: multiple object links; invalid/duplicate references; Employee-to-Contact reassignment; single-assignee enforcement; stale-write rejection; system timestamps/authorship; immutable comments; completion/no reopening; retained processed date; case ownership; authorization and persistence after restart.
- The new isolated Playwright walkthrough passed across all three case roles: create/edit case, link employee and assignment, add/edit/reassign activity, comment, conflict with another writer while preserving input, complete, filter, reload and mobile width. Inspected desktop and 390px mobile screenshots. The fixture serves this checkout's actual built pages and isolated runtime; it does not reuse an unrelated running application. The browser was supplied temporarily by an npm-distributed Chromium binary after the normal browser download failed.
- Existing dashboard and capacity unit suites passed: 14 tests.
- All six SQL migrations applied in PGlite (embedded PostgreSQL); duplicate case links, single-assignee and completion-date checks, and comment foreign keys were exercised. This is a migration/constraint smoke test, not a native PostgreSQL runtime integration run. Existing application data was not modified.
- `git diff --check` passed.

`mde verify --current` was attempted and returned exit 127 (`mde: command not found`). The CLI is not installed in this execution environment. No formal verification pass, independent audit, full PostgreSQL regression, deployment or Goal acceptance is claimed. Existing Evidence Package files were not edited. Historical findings and the latest assignment-workflow evidence remain intact.

## Method reconciliation - 2026-10-18

Ran mde update-app: local Method 0.3.138 -> installed Method 0.3.135, 11 upstream files replaced, commit c9a9381. No merge copies or conflicts were reported. The installed distribution is older than the prior local copy; this is not an upgrade beyond 0.3.138. mde changes read the one official entry after the last reconciled version, 0.3.134.

- 0.3.135 log-level configuration is already present: .env.example declares MDE_LOG_LEVEL=info and explains all four levels; App and architecture document app/logs/runtime.log. Startup launches a separate runtime with the project environment. No configuration or business-data change was needed.
- Reviewed the downgrade diff as well: retained the application's newer app/backend/app.ts Entity Class registration and all existing Gherkin scenarios. The workspace runtime supports that module. No deliberate application Method edits required a merge. The older UI check no longer demands operation-to-page coverage; this does not resolve the substantive contact-maintenance finding F-006.
- Recorded F-008 for the older Method's class-path guidance and dual-source wording versus the current runtime-only implementation and historical full-stack Goal. Did not silently change the Goal, Strategy, selected Targets, runtime architecture or business policy.
- Fixed one browser assertion in app/tests/browser/approval-flow.ts to identify the exact responsibility supplied by the test, rather than a broad expression matching both the responsibility and a linked cell.

Validation: the first current and prototype runs overlapped and collided in Playwright trace artifacts; those runs failed and are not evidence of a pass. After the exact-locator repair, ran mde verify --current sequentially: build passed, isolated HTTP case-work test passed, all 22 API tests, all 5 browser tests and all 18 rule scenarios passed. Then targeted prototype verification passed its fresh five-test UI run (other counts retained from the current run); targeted ui-design verification also ran. Each formal verdict remains Partial, exit 1: existing F-002 named-Check mapping gaps and F-009 requirements diagrams/operation-reference gaps remain. Stopped after the repair rerun; no check was waived and no Target was manually completed or verified.

Health identifies this checkout at C:/mde/ws/mdex/apps/hr-prototypex with 11 entities and PostgreSQL, serving http://127.0.0.1:5183/hrproto/ with runtime port 3093. The fresh startup test passes; this supersedes the older F-007 port/provenance observation for this run. No new audit or full Evidence Package was produced. Only verifier/test-generated diagnostic evidence changed.

Method reconciled to 0.3.135. This records the reviewed changes and explicit remaining findings, not full application conformity or Goal achievement.

## Method reconciliation - 0.3.141

Requested on 2026-10-18; checks completed 2026-10-19 UTC. mde update-app reports Already up to date at 0.3.141. The Method had already been installed by commit f07b063 (0.3.135 -> 0.3.141); no files needed merging in this invocation. Read all six entries after the last reconciled version 0.3.135 using mde changes.

- 0.3.136: restored operation-to-page checking reproduces the known missing contact actions, F-006. Retained the finding; no action names were added without usable UI.
- 0.3.137: app/backend/app.ts already registers the Entity Classes. Corrected stale ProjectAssignment paths in app/README.md and specs/architecture/overview.md. This resolves the class-layout part of F-008 without moving functioning code or changing the architecture.
- 0.3.138: existing app/tests/features scenarios run through the runtime CLI on JSON and PostgreSQL, and the test adapter merges their Cucumber results. The current nine scenarios pass on both stores. Missing rule cases remain part of F-002.
- 0.3.139: inspected mdex-scenarios --steps and the current coverage report. It measures only 1/27 operations, 0/6 use cases and 1/12 rules held/refused, with no Gherkin browser page measurement. Updated F-002 with the broader coverage gaps and required application-specific steps. Passing separate regression suites do not fill those counters. Existing F-006/F-009 also prevent complete use-case/page coverage; retained the Method's repeated-failure stop rather than claiming conformity.
- 0.3.140: no entity applies User Account and no login identities are requested by this Goal. The current role-header demo is the documented before-users mode; did not apply the optional Feature, provision accounts, add passwords or change identity behavior. Authentication settings remain optional until that Feature/scope is selected.
- 0.3.141: the NestJS/Express authentication adapters apply when building that authenticated backend. This application's current authoritative entity server is the MDE runtime; no NestJS auth integration or user-table migration is applicable to the present demo. The historical full-stack Goal mismatch remains recorded in F-008.

Current verification passed its cached build, fresh isolated HTTP case-work test, 22 API tests, five browser tests and 18 rule-scenario executions. Formal verdict remains Partial, exit 1, with repeated diagram/operation gaps F-009 and Check mapping gaps F-002. Routed diagnostics also show real missing contact actions (F-006) and authorization drift from incomplete case use-case references (F-009); authorization was not blindly regenerated to remove working grants. The current health check identifies this checkout and PostgreSQL on runtime port 3093; pages remain at http://127.0.0.1:5183/hrproto/.

Method reconciled to 0.3.141. All six changes are reviewed, with remaining application conformity gaps explicitly recorded. Goal, Strategy, selected Targets and business policy are unchanged. No full Evidence Package, audit, release, acceptance or manual completion/verification stamps were produced.

Targeted follow-up: mde verify --target prototype rebuilt successfully and passed all five fresh UI tests; its API/scenario counts were retained from the current run. mde verify --target ui-design also ran. Both verdicts remain Partial with the recorded repeated findings. git diff --check passed. No regression failure remains in these runs.

## Method reconciliation - 0.3.148

Requested 2026-10-19. `mde update-app` reports Already up to date: commit 9093314 had already installed the Method (0.3.141 -> 0.3.148), and this run had no files to merge. The tools are 0.3.216. Read the seven entries after the last reconciled version, 0.3.141, with `mde changes`.

- 0.3.142, custom operations: no design declares an operation other than create, read, update, delete or a transition, so no Entity Class method is needed. The working tree's Entity Classes now extend the runtime's `EntityClass`: ProjectAssignment, ClientContact (new), Case, CaseObject, Activity and ActivityComment, registered in `app/backend/app.ts`. The `code` rules in project-assignments name their methods (`clientProjectMatch`, `configuredContactRole`, `approvalRequired`). This was uncommitted work already in the tree; I verified it but did not write it.
- 0.3.143, the Method review: the Specs already follow the layout (requirements, architecture, design; no `specs/technology/` or `specs/integrations/`). The Audit Trail and Optimistic Concurrency changes concern the persistence build Features, and those Targets are left out. Guided identity does not apply to the Prototype Strategy.
- 0.3.144, the application as a class: optional. `app.ts` still exports only `entityClasses`, which runs as a plain Application. No Spec applies Own Records Only.
- 0.3.145, business events: no requirement declares a Business Event and no capability reacts to one, so `events` and `subscriptions` stay empty.
- 0.3.146-0.3.148, `work-items` and `comments`: no capability applies them, so nothing changes. The Method's `work-items` covers what ad-hoc-work does locally. Whether to adopt it is open in questions.md; the Goal, Strategy and Targets are unchanged.

Verification: `mde verify --current` passed the build, 22 of 22 API tests, 5 of 5 browser tests and 22 of 22 scenarios. The formal verdict is still Partial for the known gaps: requirements diagrams 14 of 16 and ActivityComment.create used by no use case (F-009), and Checks still not run (F-002). The update added no new failure. No Target was stamped completed or verified by hand. No audit or full Evidence Package was produced.

Method reconciled to 0.3.148.

## Ad-hoc work aligned to the work-items Feature

Requested by the user on 2026-10-19; done 2026-10-20 on Method 0.3.148. Scope `ad-hoc-case-activities` (business-requirements, ui-design, prototype). The Goal, Strategy and Targets are unchanged.

- **Requirements:** `ad-hoc-work/overview.md` applies `work-items` in its `## Features`:
  - links: the six business entities;
  - depth: 2;
  - comments: on work items;
  - assignees: Employee and ClientContact records;
  - `### Extends WorkItem` and `### Extends Assignment`;
  - initial lists: Case, Task, Follow-up; Responsible, Candidate.

  The four entity specs Case, CaseObject, Activity and ActivityComment are removed. Two rules replace theirs, `business-rules/case-structure.md` and `single-responsible.md`. The use case `coordinate-case-work` now invokes WorkItem, Link, Assignment and Comment operations. `reopen`, `cancel`, `move`, `unlink` and `history` are invoked by no use case, so no role is granted them. The ERD, glossary, domain, role texts, page set and navigation are updated.
- **Design:** `app/scripts/design-activities.mjs` compiles the six contributed entities from the Method's catalog (`provider` work-items/comments 0.3.148 with the overview's options, `wi_` tables, the Feature's nine events) and the two code rules, then derives grants (operations nothing invokes are explicitly denied). `design-contributed` passes.
- **App:**
  - `backend/WorkItems.ts`: WorkItem and Assignment extend the runtime's classes for case-structure and single-responsible. A new Responsible ends the current one in the same transaction. `CaseActivities.ts` is removed.
  - Migration `007_work_items.sql`: the `wi_` tables and the initial lists. The old case tables were empty and are dropped; the migration refuses if they hold records.
  - The Cases pages work on cases and tasks. `data.ts` gains `run` and exposes every granted operation.
- **Runtime (`packages/runtime`, untracked `src/work/`):** WorkItemClass now refuses a blank title, as the Feature defines it, with a new test; 12 of 12 work-items tests pass. Rebuilt `dist`, which predated the work exports.
- **Behaviour changes:**
  - A stale edit of a task is no longer refused: the Feature's WorkItem has no version.
  - A role links only records it may read: the runtime checks the target with the caller's read grant.
  - A task's type is chosen from a list (Task, Follow-up) instead of free text.

Verification:

- The HTTP regression (`tests/case-activities.test.mjs`) and the browser test pass against the runtime on JSON.
- On PostgreSQL, the restarted app applied migration 007, and an end-to-end HTTP smoke test passed. Its records were then removed from the demo database.
- `mde verify --current`: build passed; 22 of 22 API tests, 5 of 5 browser tests and 22 of 22 scenarios passed. Operations used is now 10 of 10.
- The business-requirements `rule-ids` check fails because the tools do not read rules on contributed concepts. Recorded as F-010, with the other tool gaps (`mde authorization`, `design-use-cases`, `design-pages`, `designs-use-catalog`). F-002 and F-009 remain. No Target was stamped completed or verified.

## Method 0.3.152, online help, F-010 — 2026-10-20

Done by the MDE framework session at the user's request (no app agent running).

- **Method 0.3.148 → 0.3.152** (`mde update-app`, no conflicts): contributed concepts read by the tools (0.3.149), the runtime's address from `.env` (0.3.150), online help and the user guide's page sections (0.3.151), two more checks for contributed concepts and Feature columns (0.3.152).
- **F-010 resolved:** *Coordinate case work* lists its operations in `## Invoked Entity Operations` (and links its behavior diagram, now drawn); `mde authorization` derives the grants; `app/scripts/design-activities.mjs` is retired. `work-items` and `comments` are recorded in `specs/design/catalog.json` again.
- **Design:** the six contributed entities' titles no longer begin with a space and are compiled at 0.3.152; every operation carries its requirement's description, and the work-item operations the pages offer their titles. `version` on Employee and ClientContact is the optimistic-concurrency Feature's (the design's `extra`), no longer declared in their specs: declaring it too stopped the runtime loading the model.
- **Online help** (`online-help`, applied in the Domain): `app/docs/user-guide.md` (roles, sign-in, navigation, a section per page for all 17 pages, six walkthroughs); `<HelpPanel>` beside `<main>`, loading through `data.ts` (`helpFor`), its links through the router; `tests/browser/user-guide.spec.ts` takes `app/docs/screenshots/<page>.png` and proves the Feature's four promises. The older browser specs look for links and headings in the page, the menu or the welcome page, not in the help beside it.
- **A fix found on the way:** the employee wizards read `store.Employee` before it loaded when opened directly; they wait for it now.
- **Verification:** `mde verify --current`: build passed; 22 of 22 API tests, 8 of 8 browser tests, 22 of 22 scenarios. Requirements diagrams 14 of 14. Partial only for named Checks `--current` does not run and scopes not yet completed. F-006 (client contacts in *Prepare client project*) stays open; the admin guide is not written yet.
