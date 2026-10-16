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
