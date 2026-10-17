---
type: audit-report
target: run-app
---

# Run application audit

Independent auditor: fresh delegated agent, not the author. Scope: completed `*` record. Judged against `method/targets/audit/run-app.md`. Date: 2026-10-16 UTC (2026-10-15 local).

Witnesses: direct source inspection of package scripts, config/build/runtime/database/test scripts, backend routing and frontend configuration; direct execution of health, restart and the Vite development command; HTTP read-back captured in [runtime observations](runtime-observations.json). Existing test names/statuses were not treated as independent audit observations. No application or Spec outputs were changed.

| Concern | Verdict | Witness | Severity | Fix |
|---|---|---|---|---|
| Runtime role declarations and substance | genuine | Root scripts delegate to App. Install invokes locked npm dependencies and Chromium; build executes both TypeScript projects and Vite; test launches Vitest and Playwright, removes stale raw results and returns failure for missing/failed current output. The test bodies actually use API/database reads, writes, constraints and process ownership; they are not empty success handlers. | low | None. |
| Start/health roles and safe restart | genuine | Direct health returned HR-Prototype and healthy hrproto database. Independent restart log stopped owned PID 29388 and reached healthy exit 0; run.json then held PID 664. A fresh authenticated API read returned EMP-001 through EMP-004. Startup invokes create/migrate/insert-only seed, not reset. | low | None. |
| Destructive reset separation | genuine | Only explicit db:reset calls reset; it requires HRPROTO_RESET_CONFIRM equal to configured DB_NAME and project-owned Docker mode. Ordinary start/create/migrate/seed contain no DROP. Reset was not executed against retained demo data. | low | None. |
| Configured base, assets, API and no empty fallback | genuine | Vite requires BASE_PATH/API_BASE and sets asset base and injected API base; React uses BASE_URL basename and same-origin fetch; Nest mounts configured API/static prefixes and path-scoped cookies. Direct /hrproto/ and /hrproto/employees reads returned application HTML; /hrproto/api/health and authenticated records returned actual JSON. No fixed absolute API host or literal CORS allow-list is present. | low | None. |
| Vite development proxy matches runnable backend | fake | `npm --prefix app run dev` failed with `Error: Port 5173 is already in use`. frontend/vite.config.ts binds WEB_PORT and proxies to API_PORT, while scripts/config.mjs requires WEB_PORT === API_PORT and backend/main.ts listens on WEB_PORT. With backend running Vite cannot bind; with backend stopped the proxy targets Vite itself. Thus the claimed development proxy path is not runnable with the supported configuration. | medium | In app/frontend/vite.config.ts, app/scripts/config.mjs and app/backend/main.ts define a supported distinct development frontend/backend port arrangement while retaining the built single-origin deployment; update .env.example/app/README.md and exercise a proxied session plus record read through Vite. F-001. |
| Discoverable root operation mappings and truthful errors | genuine | Root package provides install/build/test/start/stop/health. app/README.md maps database create/migrate/seed/reset separately. Runtime catches errors and sets exit 1; the independently executed development command actually failed rather than reporting success. Build/test scripts propagate child failures and require real output. | low | None. |
| Reverse-proxy/Apache deployment parity | not-exercised | No running Apache or production reverse-proxy environment was available in this local approved demonstration. Local HTTP routing is not evidence of external-origin proxy behavior. | medium | Exercise base paths, assets, cookies and mutating requests through the intended reverse proxy before claiming deployment parity; include backend/main.ts origin validation in that exercise. |
| Independent interactive browser routing | not-exercised | Browser control reported `Browser is not available: iab`; inventory contained no browsers or apps. Independent HTTP deep-link/API reads were possible, but no claim of interactive rendering or browser actions is made. The executable browser suite is verification evidence, not a substitute for this missing independent observation. | low | Repeat the independent browser walkthrough when a supported browser surface is connected. |

5 genuine · 1 fake · 2 not-exercised

Fakes ranked: **F-001 (medium)** — correct the incompatible Vite/backend port model in the named files and independently demonstrate proxied API use. This is a real run-app defect despite structural verification accepting configuration-derived paths. Audit judges and does not repair it.

Server/web-ui architecture conformance reports are outside the selected Targets; this report does not claim to audit those left-out Targets.
