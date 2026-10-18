# Test report — mde:build and mde:test

Result: **passed**.

| Check | Result | Detail | Log |
|---|---|---|---|
| `mde:build` | passed | not rebuilt: the sources are unchanged since the build at 2026-10-18T23:54:21.128Z · built shared model (app/dist, 2 files), frontend (app/frontend/dist, 93 files) |  |
| `mde:test` | passed | only ui (exit 0, 18.6s), for prototype · 22 of 22 tests passed (api) · 5 of 5 tests passed (browser) · 18 of 18 scenarios passed (scenarios) | [test-ui.log](logs/test-ui.log) |
| `diagrams-all` | partial | 17 of 20 required diagrams delivered (85%); to do: 1 use-case behavior, 1 state, 1 physical data model |  |
| `feature-checks` | failed | 29 of 105 Checks hold, 20 fail, 8 short, 45 missing, 2 not applicable; 0 not yet proved |  |

A missing, skipped, or failed check is not a pass.
