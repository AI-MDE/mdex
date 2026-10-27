# Test report — mde:build and mde:test

Result: **passed**.

| Check | Result | Detail | Log |
|---|---|---|---|
| `mde:build` | passed | exit 0, 14.7s · built shared model (app/dist, 2 files), frontend (app/frontend/dist, 93 files) | [build.log](logs/build.log) |
| `mde:test` | passed | exit 0, 79.2s · 22 of 22 tests passed (api) · 8 of 8 tests passed (browser) · 22 of 22 scenarios passed (scenarios) | [test.log](logs/test.log) |
| `diagrams-all` | partial | 17 of 18 required diagrams delivered (94%); to do: 1 physical data model |  |
| `feature-checks` | failed | 42 of 107 Checks hold, 11 fail, 6 short, 45 missing, 2 not applicable; 0 not yet proved |  |

A missing, skipped, or failed check is not a pass.
