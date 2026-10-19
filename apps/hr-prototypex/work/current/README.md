---
type: current-work
---

# Current Work

## Strategy

[Prototype](../../method/strategy/prototype.md), chosen 2026-10-14; full-stack nest-carbon route.

## Current scope

The full-stack prototype includes role CSFs and dashboards at [HR-Prototype](http://127.0.0.1:5173/hrproto/). Method is reconciled to 0.3.134. The update passed both builds, all 14 API-mode regression tests and all four runtime-mode browser tests; the app is restored to runtime/PostgreSQL mode. Current/targeted verification remains **Partial**, and the historical full Evidence Package is **Partial**: [F-002](findings.md#f-002) records result-mapping/coverage gaps, and the independent CSF audit leaves live dashboard behavior unexercised. The audit found 2 genuine concerns and no fake concerns in that scope. Policy thresholds remain provisional; the Goal is not marked achieved.

- [App operations and configuration](../../app/README.md)
- [Architecture](../../specs/architecture/overview.md)
- [Page set](../../specs/design/page-set.md)
- [Status and verification](status.md)

## Latest verification - 2026-10-17

Full verification is **Partial**, with regression failing. The build and 20 rule scenario executions pass; 5 of 6 unit/integration tests pass. The restored startup test refuses an occupied port. Runtime health identifies the running application as a different workspace, so the four passing browser tests cannot verify this checkout. See [Status](status.md), [F-007](findings.md#f-007), the missing contact UI in [F-006](findings.md#f-006), and the repeated mapping/coverage gap in [F-002](findings.md#f-002). This supersedes earlier runtime availability and verification claims above. No new audit was performed.


## Ad-hoc case activities — 2026-10-18 UTC

Added shared cases and related business objects, Employee/ClientContact activity assignment, completion timestamps and immutable comments. Open **Cases** from HR Administrator, People Manager or Project Coordinator, or use a business profile's **View case activities** link. Integrated with the latest assignment-request workflow and runtime refactor. Migration 006 follows assignment requests' migration 005. Direct model/build, HTTP persistence, browser and migration checks pass; formal `mde verify --current` is blocked here because the MDE CLI is not installed. See Status for the exact validation and limits.

## Method update - 2026-10-18

Method reconciled to the installed 0.3.135 (the local copy was 0.3.138). Runtime log configuration already conforms. The sequential current verification passes build, 22 API tests, five browser tests, 18 rule scenarios and the isolated HTTP case workflow; formal verdict remains Partial under F-002 and F-009. F-008 records the older Method/runtime-layout and source-selection mismatch. This checkout is healthy at http://127.0.0.1:5183/hrproto/ with its own runtime on 3093. See the latest Status entry for the exact results; it supersedes the historical environment and port limitations above.

## Method reconciliation - 0.3.141

The installed Method is current at 0.3.141; all changes since 0.3.135 are reviewed. Corrected Entity Class documentation paths. Optional User Account/authentication was not selected; demo role headers remain supported. Fresh regression passes (22 API tests, five browser tests, 18 rule scenarios and isolated HTTP case work), but formal verification remains Partial under F-002/F-006/F-009. Expanded scenario coverage and authorization drift are documented in Findings. F-008's class-layout mismatch is resolved; its Goal/source-selection discrepancy remains. See the latest Status entry for details.
