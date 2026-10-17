---
type: evidence-package
commit: d4419bc
produced-by: mde verify 0.3.195
produced-at: 2026-10-16T23:33:11.395Z
---

# Evidence

**Partial — not release-ready.** Evidence is short of what is wanted; 1 blocking finding is open. Short of what is wanted: Audit report: business-requirements. 1 Check not run.

Produced by `mde verify` at 2026-10-16T23:33:11.395Z, commit `d4419bc` plus uncommitted changes.

For: the whole application, under the Prototype Strategy, at the design stage (verification optional: information, not a gate). The Targets are those the Goal records.

## Audit

**7 genuine · 1 fake · 3 not exercised**, judged by a second agent (`mde audit`) across 2 reports.

| Target | Genuine | Fake | Not exercised |
|---|---|---|---|
| [business-requirements](audit/business-requirements.md) | 2 | 0 | 1 |
| [run-app](audit/run-app.md) | 5 | 1 | 2 |

Most severe fakes (each report lists them all, with its witness):

- **medium** · run-app: Vite development proxy matches runnable backend — In app/frontend/vite.config.ts, app/scripts/config.mjs and app/backend/main.ts define a supported distinct development frontend/backend port arrangement while retaining the built single-origin deployment; update .env.example/app/README.md and exercise a proxied session plus record read through Vite. F-001.

## Business requirements (completed 2026-10-16; not verified since; audited 2026-10-16)

| Evidence | Status | Result | Rule |
|---|---|---|---|
| [OKF compliance](checks/feature-checks.md) | ✅ Passed | 30 files conform | Every requirement Spec is as the OKF profile requires: front matter naming a concept type the Meta-model defines, the reserved files, semantic identifiers, and links that resolve. |
| [Requirements diagrams](checks/feature-checks.md) | ✅ Passed | 11 of 11 diagrams (100%) | The diagrams the Method requires of the requirements are delivered (data models, use cases, states), and those rendered from DOT are current. |
| [Entity placement](checks/feature-checks.md) | ✅ Passed | 5 entities placed | Every entity is in an ABE folder under its capability, each ABE has its Primary Entity, and entity names are unique. |
| [Entity model](checks/feature-checks.md) | ✅ Passed | 5 entities well formed | Each entity has typed attributes and a key, its relationships as the table linking real entities, and transitions between its declared states, held by an enum attribute. |
| [Requirement links](checks/feature-checks.md) | ✅ Passed | 90 links resolve | Every link inside the requirements resolves. |
| [Use case references](checks/feature-checks.md) | ✅ Passed | 5 use cases reference real roles and operations | Every use case names roles that exist as its actors, and invokes operations its entities declare. |
| [Operations used](checks/feature-checks.md) | ✅ Passed | 6 of 6 operations invoked by a use case | Every operation that changes something is invoked by some use case. |
| [Roles](checks/feature-checks.md) | ✅ Passed | 3 roles, each an actor | Roles are kept at the top level, each the actor of some use case. |
| [Business rules](checks/feature-checks.md) | ✅ Passed | 7 rules, each id once | Each rule of its own file is linked from an entity it governs, and each rule id is used once. |
| [Capabilities](checks/feature-checks.md) | ✅ Passed | 3 capabilities with their overview | Each capability's overview lists its ABEs, its own first, and links its workflows. |
| [Domain](checks/feature-checks.md) | ✅ Passed | Purpose and Scope written | The Domain's Purpose and Scope are written. |
| [Audit report: business-requirements](audit/business-requirements.md) | ⚠️ Partial | 2 of 3 concerns genuine (67%) | A second agent judged the Target's Audit concerns, each with a verdict and a witness. |

Checks: 11 passed · 1 not run

| Check | Status | Witness | Claim |
|---|---|---|---|
| `business-requirements-abe/entity-placement` | ✅ Passed | [Entity placement](checks/feature-checks.md) | Is every entity in an ABE folder under its home capability, with one Primary Entity per ABE (named after its folder), and is every entity name unique (`mde verify`, Entity placement row)? |
| `business-requirements-business-rule/rule-ids` | ✅ Passed | [Business rules](checks/feature-checks.md) | Is every rule of its own file linked from an entity it governs, and every rule id used once (`mde verify`, Business rules row)? |
| `business-requirements-capability/overview-lists` | ✅ Passed | [Capabilities](checks/feature-checks.md) | Does each capability's overview list the ABEs it uses, its own first, and link each of its workflows (`mde verify`, Capabilities row)? |
| `business-requirements-diagrams/requirements-diagrams-delivered` | ✅ Passed | [Requirements diagrams](checks/feature-checks.md) | Are the diagrams the Method requires of the requirements (the conceptual data model, a logical data model per ABE, the use-case diagram, a behavior diagram per use case, a state diagram per entity with business states) delivered, and every SVG rendered from DOT current (`mde verify`, Requirements diagrams row)? |
| `business-requirements-domain/domain-written` | ✅ Passed | [Domain](checks/feature-checks.md) | Are the Domain's Purpose and Scope written, not left as "Not yet described" (`mde verify`, Domain row)? |
| `business-requirements-domain/links-resolve` | ✅ Passed | [Requirement links](checks/feature-checks.md) | Does every link inside the requirements resolve (`mde verify`, Requirement links row)? |
| `business-requirements-entity/entity-model` | ✅ Passed | [Entity model](checks/feature-checks.md) | Does every entity have an attributes table with types of the Method and a key, a Display label naming its attributes (not the bare id), its relationships as the table (Related, Role, Cardinality, Kind, Cascade) with valid values linking real entities, transitions only between its declared states, and an enum attribute holding those states (`mde verify`, Entity model row)? |
| `business-requirements-entity/operations-used` | ✅ Passed | [Operations used](checks/feature-checks.md) | Is every operation that changes something invoked by some use case (`mde verify`, Operations used row)? |
| `business-requirements-role/roles` | ✅ Passed | [Roles](checks/feature-checks.md) | Are roles kept only at the top level (`specs/requirements/roles/`), each the actor of some use case (`mde verify`, Roles row)? |
| `business-requirements-use-case/use-case-references` | ✅ Passed | [Use case references](checks/feature-checks.md) | Does every use case name roles that exist as its actors, and invoke only operations its entities declare (`mde verify`, Use case references row)? |
| `business-requirements-use-case/use-cases-real` | ⏳ Not run | — | Does every use case name an actor and invoke more than one operation, each one its entity declares (`mde verify`, Use cases row)? |
| `okf-compliance/okf-requirements` | ✅ Passed | [OKF compliance](checks/feature-checks.md) | Is every requirement Spec as the OKF profile requires: front matter naming a concept type the Meta-model defines, the reserved files, semantic identifiers (`mde verify`, OKF compliance row)? |

## UI design (in progress: shown, not graded)

| Evidence | Status | Result | Rule |
|---|---|---|---|
| [Page set](../specs/design/page-set.md) | 📄 Present | recorded in specs/design/page-set.md | The pages the application should have are recorded in the Specs, as what the pages built are measured against. |
| [Navigation diagram](checks/feature-checks.md) | ✅ Passed | 1 of 1 diagrams (100%) | The navigation diagram is delivered, and current if rendered from DOT. |
| Audit report: UI design | ⏳ Pending | — | A second agent judged the Target's Audit concerns, each with a verdict and a witness. |

Checks: 2 passed · 2 not run

| Check | Status | Witness | Claim |
|---|---|---|---|
| `complete-design-json/design-pages` | ⏳ Not run | — | Is every page of the page set designed in exactly one capability, with roles, fields, and actions that exist (roles in the requirements, fields on its entity, actions as `Entity.operation`)? |
| `ui-design-navigation-diagram/navigation-drawn` | ✅ Passed | [Navigation diagram](checks/feature-checks.md) | With a user interface, is the navigation diagram delivered, in `specs/design/diagrams/` (`mde verify`, Navigation diagram row)? |
| `ui-design-operation-coverage/use-cases-proven` | ⏳ Not run | — | Is every use case, and every operation it invokes, proven by a test scenario tagged with the use case or the `entity.op` (`mde verify`, Scenarios row)? |
| `ui-design-the-page-set/page-set-recorded` | ✅ Passed | [Page set](../specs/design/page-set.md) | With a user interface: is the page set recorded in `specs/design/page-set.md`, the pages the built ones are measured against (`mde verify`, Page set row)? |

## Prototype (later: not started)

| Evidence | Status | Result | Rule |
|---|---|---|---|
| Audit report: Prototype | 🕒 Later | — | A second agent judged the Target's Audit concerns, each with a verdict and a witness. |

Checks: 1 later

| Check | Status | Witness | Claim |
|---|---|---|---|
| `prototype/authorization-current` | 🕒 Later | — | For role-based behavior: is `specs/design/authorization.json` current with the use cases (`mde authorization --check`)? |

Not kept for this Goal: Architecture (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Application design (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), API design (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Persistence design (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), API (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Persistence (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Server (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Web UI (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Testing (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Evidence (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Documentation (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Deployment (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Development setup (left out by the Goal, not part of this strategy: Optional formal Target under the Prototype selection approved by mde proceed on 2026-10-14; applicable minimal prototype outputs and runnable baseline are still required.), Run the application (left out by the Goal, not part of this strategy: Replaced by the Prototype Strategy (Method 0.3.118), whose Targets are business-requirements, ui-design and prototype; its full-stack runnable baseline now sits in the Strategy (On a full stack). Left out by the user on 2026-10-15; the dates above are its history.).

## Open findings

- **Blocking** [F-002](../work/current/findings.md#f-002) — UI operation coverage remains not-run after scenario trace repair (Open)
- [F-001](../work/current/findings.md#f-001) — Vite development proxy cannot coexist with backend (Open)

All findings: [findings](../work/current/findings.md).
