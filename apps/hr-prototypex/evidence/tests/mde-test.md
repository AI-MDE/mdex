# Test report — mde:build and mde:test

Result: **not passed**.

| Check | Result | Detail | Log |
|---|---|---|---|
| `mde:build` | passed | exit 0, 22.5s · built shared model (app/dist, 2 files), frontend (app/frontend/dist, 93 files) | [build.log](logs/build.log) |
| `mde:test` | failed | exit 1, 32.3s · 5 of 6 tests passed, 1 failed (api) · 4 of 4 tests passed (browser) · 20 of 20 scenarios passed (scenarios) | [test.log](logs/test.log) |
| `diagrams-all` | partial | 14 of 15 required diagrams delivered (93%); to do: 1 physical data model |  |
| `feature-checks` | failed | 33 of 105 Checks hold, 18 fail, 6 short, 45 missing, 2 not applicable; 0 not yet proved |  |

A missing, skipped, or failed check is not a pass.
