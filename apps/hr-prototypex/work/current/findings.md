---
type: finding
---

# Findings

| ID | Topic | Severity | Disposition |
|---|---|---|---|
| F-001 | Vite development proxy cannot coexist with backend | non-blocking | Open |
| F-002 | UI operation coverage remains not-run after scenario trace repair | blocking | Open |
| F-006 | Client-contact maintenance is absent from the page design and frontend | blocking | Open |
| F-007 | Configured ports serve another workspace; local startup and browser provenance are blocked | blocking | Open |
| F-008 | Installed Method predates the application's runtime layout and source selection | non-blocking | Open |
| F-009 | Case requirements diagrams and operation references are incomplete | blocking | Open |
| F-010 | MDE tools do not read requirements on a Feature's contributed concepts | blocking | Resolved 2026-10-20 |

## F-008

Method reconciliation, 2026-10-18. Non-blocking for this update; open compatibility/documentation gap.

The installed CLI replaced Method 0.3.138 with 0.3.135. Its Entity Class guidance names app/classes, but this application uses app/backend/app.ts and the workspace runtime explicitly loads that module (packages/runtime/src/meta/load.ts). Kept the functioning module and existing rule scenarios rather than undoing the integrated runtime work. The restored Prototype wording describes switching between runtime and a built API; app/frontend/src/data.ts and app/scripts/config.mjs currently support only runtime, and the old API implementation is absent. Restoring that backend would be new implementation, not a log-level configuration correction. The Goal still records the earlier full-stack selection. Reconcile that recorded architecture/Goal with the runtime implementation in the next scope decision; this update neither changes the Goal nor claims dual-source support. Historical F-006 remains open even though the older Method drops its operation-to-page check.

## F-009

Update verification, 2026-10-18. Blocking complete requirements verification; Open.

The sequential repair rerun of mde verify --current passes build and executable regression, but again reports only 14 of 16 requirements diagrams and incomplete operation use (including ActivityComment.create invoked by no use case). See evidence/checks/feature-checks.md. Existing F-002 also still reports named Checks not-run. Stopped after the repair rerun as the Method requires; no completion stamps or substitute evidence were added. Complete the case-work use-case references and missing diagrams in their owning requirements, then verify that scope.

## F-001

Independent run-app audit, 2026-10-16 UTC (2026-10-15 local), medium audit severity; non-blocking for continued review of the built local prototype, but blocks a claim that development proxy parity is genuine. Disposition: Open.

`npm --prefix app run dev` fails with `Error: Port 5173 is already in use` alongside the running backend. `app/frontend/vite.config.ts` binds WEB_PORT and proxies to API_PORT, `app/scripts/config.mjs` requires those ports equal, and `app/backend/main.ts` binds WEB_PORT. Stopping the backend instead makes the development proxy point at itself. See [audit verdict and fix](../../evidence/audit/run-app.md) and [direct observations](../../evidence/audit/runtime-observations.json).

Repair the development port arrangement in those three files, document it in `.env.example` and `app/README.md`, and independently exercise a session and record read through Vite. Retain the configured same-origin built application. The auditor did not fix or accept this finding; review decides the next work.

## F-002

Dashboard refinement, 2026-10-16 UTC. Blocking a UI-design completion/verification claim; the built dashboards remain available for review. Disposition: Open.

The first `mde verify --current` passed requirements but reported `ui-design-operation-coverage/use-cases-proven` not-run. Added use-case tags to an executable-results adapter, explicitly requiring the existing API persistence and browser five-workflow tests to pass. Ran the complete regression: 9 Vitest tests and 4 Playwright tests passed. The second `mde verify --current` still reports that named Check not-run, although [scenario diagnostics](../../evidence/checks/scenarios.md) now recognize all five use cases and [current scenario results](../../evidence/checks/runtime-scenarios.json) record their passing execution. Rule scenario tags remain absent, separately reported by the diagnostic.

Per the Method's one-fix rule, stopped after the repeated unresolved check. No Check was weakened or waived. The UI-design role-success-factors record remains started, not completed. Next work should diagnose the named Check's result mapping versus the scenario row, and repair/prove the mapping without claiming that an absent check passed. Application output and passing tests are separate from this verification gap.

### F-002 update - Method 0.3.125 / tools 0.3.195

The official update and full verification reproduce the result-mapping gap. `mde check` and [feature-checks](../../evidence/checks/feature-checks.md) pass `complete-design-json/design-pages` and `business-requirements-use-case/use-cases-real`; full `mde verify` lists both as not-run. The routed `ui-design-operation-coverage/use-cases-proven` now executes but fails for seven missing business-rule scenario tags; full verification still calls that Check not-run. Thus the issue is broader than the original missing use-case tags, which were repaired. No evidence file or Check was modified to force a pass. Existing repeated-check stop remains in effect; UI-design stays in progress and the requirements verification stamp must not be manufactured.

### F-002 update - Method 0.3.134 / 2026-10-17

Current and targeted verification still report the named design-pages, use-cases-real and operation-coverage gaps above. Targeted prototype verification also reports authorization-current as not-run, although the routed feature check passes and `mde authorization --check` confirms all five use cases. The repeated result-mapping failure remains blocking for a complete verification claim; no Target was marked completed or verified manually. The application-design Target remains left out, but its schema, completeness, meaning and reference diagnostics pass. See [feature checks](../../evidence/checks/feature-checks.md). No full Evidence Package or new audit was produced during this update.

## F-003

Design regeneration to the complete JSON design (Method `0.3.120+design-json.1`, branch `design-json`), 2026-10-16 UTC. Non-blocking. Disposition: Resolved in the design.

The previous capability designs disagreed with the requirements on two Display labels: PerformanceReview was labelled `periodStart periodEnd reviewDate` and ProjectAssignment `responsibility startDate endDate`, where the requirements say `periodStart periodEnd` and `responsibility startDate`. The application's model (`app/shared/model.ts`) already follows the requirements. The regenerated design follows the requirements; no code change is needed. The previous designs also keyed two operations `Update` and `Create`, which the Design check reads as camelCase `update` and `create`; the regenerated design uses camelCase.

## F-004

Design regeneration, 2026-10-16 UTC. Non-blocking; a Method question rather than an application defect. Disposition: Open.

The business rules written inline in an entity's Rules section (employee number uniqueness, employment interval, review interval, client code and project code uniqueness, project interval) have no identity of their own, so the design's `enforces` points to them as `<entity file>#<rule-slug>` anchors that do not exist in the Markdown. Only the rule written as its own file (`rules/assignment-commitment.md`) resolves. A stable id for an inline rule is part of the Method's open traceability question.

## F-005

Feature checks, 2026-10-16 UTC. Non-blocking; a tools question rather than an application defect. Disposition: Open.

The Features check (`features-proven`, as the old Features check before it) decides whether there is a backend by looking for `app/backend/src`, `app/server/src`, or `app/src`. This application's backend is `app/backend/main.ts`, with no `src/` folder, so the check reads it as having no backend and does not hold the optional Features' promises to tests ("not applicable"). The tools should take the backend from the architecture or the runtime scripts, not from a folder name.

## F-006

Full verification, 2026-10-17. Blocking UI-design completion. Disposition: Open.

The routed `complete-design-json/design-pages` check now fails for a substantive reason in addition to F-002's package mapping: prepare-client-project invokes ClientContact.create and ClientContact.update, but its only designed page (prepare) exposes neither. Inspection of app/frontend/src/main.tsx confirms no contact maintenance UI exists. Adding action names alone would falsely imply usable coverage. See [feature checks](../../evidence/checks/feature-checks.md). Implement a contact maintenance page and connect it to the project workflow, with create/update, role selection, refusal and stale-version behavior tested, before claiming the use case is fully usable. The existing browser walkthrough exercises the older five-workflow slice, not contact maintenance.

### F-002 verification observation - 2026-10-17, tools 0.3.212

The package still reports use-cases-real and design-pages as not run. The routed use-cases-real check passes, but design-pages genuinely fails (F-006). Operation coverage lacks executable scenarios for client-project-match, configured-contact-role, employment-interval, project-interval and review-interval. Twenty assignment-commitment scenario executions pass. The prior repeated-failure stop remains in effect; no placeholder scenarios, invented judgments or completion stamps were added.

## F-007

Full verification after one regression-adapter repair, 2026-10-17. Blocking startup verification and a claim that browser results verify this checkout. Disposition: Open.

The adapter required a deleted api.test.ts startup assertion. Added executable startup.test.ts for fresh PostgreSQL creation, migrations/seed, repeat start, health, foreign-port refusal and cleanup/restoration; retained failures as failures. The test fails because port 5173 is already occupied and startup refuses to stop an unowned process. The runtime health response at port 3092 identifies project `C:/mde/ws/samples/HR-Prototype`, not this checkout `C:/mde/ws/mdex/apps/hr-prototypex`. Thus the four browser tests pass against a different running workspace. See [test log](../../evidence/tests/logs/test.log) and [health log](../../evidence/tests/logs/health.log).

The repair rerun still fails; stopped under the Method's one-fix rule. No unrelated process was killed, private configuration changed, or failed assertion removed. Allocate separate web/runtime ports and ensure the browser configuration and health assertion identify this checkout before rerunning. The generated disposable database name was cleaned up; the other workspace remains healthy.

### F-002 / F-006 / F-009 update - Method 0.3.141

Reconciliation from 0.3.135 on 2026-10-18 (verification completed 2026-10-19 UTC). The restored design-pages check again reports prepare-client-project's missing ClientContact.create/update actions (F-006). Case operations still lack parsed use-case references (F-009); authorization-current now fails substantively because authorization.json differs from what those use cases derive. Do not regenerate authorization alone and remove working case grants: repair the owning use-case references first, then derive and verify authorization.

Method 0.3.138-0.3.139 expands the existing F-002 scenario coverage requirement. The runtime scenario runner reports 1/27 operations, 0/6 use cases, and 1/12 rules proven held/refused; browser page coverage is unmeasured because no @e2e Gherkin ran. The separate HTTP, Vitest and Playwright suites pass, but do not establish this Gherkin coverage. The suite already runs mdex-scenarios on JSON and PostgreSQL and merges its real Cucumber report. Remaining work is executable scenarios, including application-specific steps for the local assignment handler and missing contact UI, not additional tags claiming unexecuted behavior. These repeated gaps remain open under the prior repair-rerun stop; no checks or completion stamps were relaxed.

### F-008 update - Method 0.3.141

The class-layout mismatch is resolved by Method 0.3.137: app/backend/app.ts is now the documented registration point and already exists. Corrected the two stale ProjectAssignment paths in App README and architecture. The runtime-only implementation versus historical full-stack Goal/source-selection wording remains open; this reconciliation does not change the Goal or stack.

## F-010

Ad-hoc work aligned to the `work-items` Feature, 2026-10-20, Method 0.3.148, tools 0.3.216. Blocking the business-requirements `rule-ids` check; a gap in the tools, not in the application.

The Method (0.3.146-0.3.147: [Feature](../../method/metamodel/feature.md#a-feature-that-contributes-concepts), [Capability](../../method/metamodel/requirements/capability.md)) lets a capability write its own rules and use cases on the concepts a Feature contributes, and says the Authorization covers them like the application's own. Tools 0.3.216 check the compiled concepts (`design-contributed` passes), but read requirements only for entities that have a requirement spec:

- `rule-ids` requires each rule file to be linked from an entity's `## Rules`. The capability's rules on WorkItem and Assignment (`ad-hoc-work/business-rules/case-structure.md`, `single-responsible.md`) are linked from the overview's `### Extends WorkItem` and `### Extends Assignment`, because a contributed concept has no entity spec. Linking them from an unrelated entity would satisfy the check's shape only, so it was not done.
- `mde authorization` and `design-use-cases` parse `## Invoked Entity Operations` and refuse a link that is not an entity spec, so they cannot derive grants for WorkItem, Assignment, Link or Comment. The grants are compiled by `app/scripts/design-activities.mjs` from the use case's Flow, as before (F-009).
- `design-pages` reports the case pages' entity (WorkItem) and actions as unknown; `database-matches-mapping` (persistence-design, left out) expects a `target` attribute as one column and a list reference (`type_code`) as uuid.
- `designs-use-catalog` refuses `work-items` and `comments` in `specs/design/catalog.json`, although each Feature says an application records its realization there. The entries were taken out; the realization is recorded in each contributed entity's `provider` and in app/README.md.

Resolve in the MDE tools (read contributed concepts and `### Extends` rules as requirement entities and rules), then rerun `mde verify --current`. No check was relaxed or satisfied by shape.

**Resolved 2026-10-20** (Method 0.3.149, MDE tools 0.3.217 and 0.3.220). The tools read the concepts a capability's Features contribute as its requirement entities: `rule-ids` accepts a rule linked from `### Extends <Concept>`; `mde authorization` and `design-use-cases` read a concept named by its Feature's file in `## Invoked Entity Operations`; `design-pages` knows the concepts; the catalog records a Feature applied to a capability (`work-items`, `comments` are back in `specs/design/catalog.json`); `database-matches-mapping` reads a target's six columns and a list reference's text key. *Coordinate case work* now lists its operations in `## Invoked Entity Operations`; `mde authorization` derives the grants (the same as `app/scripts/design-activities.mjs` did; operations no use case invokes are unlisted rather than `[]`, refused alike), and that script is retired. The six contributed entities' titles no longer begin with a space; they were recompiled at Method 0.3.151.

### F-009 update - work-items alignment

The ad-hoc capability's own Case, CaseObject, Activity and ActivityComment entities are replaced by the `work-items` Feature's concepts, so their missing operation references (ActivityComment.create invoked by no use case) are gone: Operations used is 10 of 10. Requirements diagrams are 13 of 14. Use-case grants for the contributed concepts are derived by `mde authorization` since F-010 was resolved.

