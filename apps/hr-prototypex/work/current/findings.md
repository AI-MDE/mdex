---
type: finding
---

# Findings

| ID | Topic | Severity | Disposition |
|---|---|---|---|
| F-001 | Vite development proxy cannot coexist with backend | non-blocking | Open |
| F-002 | UI operation coverage remains not-run after scenario trace repair | blocking | Open |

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
