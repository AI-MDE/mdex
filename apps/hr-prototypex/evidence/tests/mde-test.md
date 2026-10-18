# Test report — mde:build and mde:test

Result: **passed**.

| Check | Result | Detail | Log |
|---|---|---|---|
| `mde:build` | passed | not rebuilt: the sources are unchanged since the build at 2026-10-17T22:12:22.594Z · built shared model (app/dist, 2 files), frontend (app/frontend/dist, 93 files) |  |
| `mde:test` | passed | exit 0, 77.7s · 22 of 22 tests passed (api) · 4 of 4 tests passed (browser) · 18 of 18 scenarios passed (scenarios) | [test.log](logs/test.log) |
| `diagrams-all` | partial | 16 of 17 required diagrams delivered (94%); to do: 1 physical data model |  |
| `feature-checks` | failed | 36 of 105 Checks hold, 15 fail, 6 short, 45 missing, 2 not applicable; 0 not yet proved |  |

A missing, skipped, or failed check is not a pass.
