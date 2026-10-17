# Test report — mde:build and mde:test

Result: **passed**.

| Check | Result | Detail | Log |
|---|---|---|---|
| `mde:build` | passed | exit 0, 33.2s · built backend (app/dist, 5 files), frontend (app/frontend/dist, 93 files) | [build.log](logs/build.log) |
| `mde:test` | passed | only ui (exit 0, 20.9s), for prototype · 10 of 10 tests passed (api) · 4 of 4 tests passed (browser) | [test-ui.log](logs/test-ui.log) |
| `diagrams-all` | partial | 14 of 15 required diagrams delivered (93%); to do: 1 physical data model |  |
| `feature-checks` | failed | 43 of 105 Checks hold, 9 fail, 5 short, 45 missing, 2 not applicable; 0 not yet proved |  |

A missing, skipped, or failed check is not a pass.
