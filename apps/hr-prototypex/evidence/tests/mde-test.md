# Test report — mde:build and mde:test

Result: **passed**.

| Check | Result | Detail | Log |
|---|---|---|---|
| `mde:build` | passed | not rebuilt: the sources are unchanged since the build at 2026-10-20T03:50:33.473Z · built shared model (app/dist, 2 files), frontend (app/frontend/dist, 93 files) |  |
| `mde:test` | passed | exit 0, 69.3s · 22 of 22 tests passed (api) · 5 of 5 tests passed (browser) · 22 of 22 scenarios passed (scenarios) | [test.log](logs/test.log) |
| `diagrams-all` | partial | 16 of 18 required diagrams delivered (89%); to do: 1 use-case behavior, 1 physical data model |  |
| `feature-checks` | failed | 32 of 106 Checks hold, 19 fail, 7 short, 45 missing, 2 not applicable; 0 not yet proved |  |

A missing, skipped, or failed check is not a pass.
