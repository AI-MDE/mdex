# MDEX Architecture Review — Main Branch Findings

**Status:** Review draft, no source-code changes  
**Repository:** `AI-MDE/mdex`, branch `main`  
**Reviewed:** 2026-10-20  
**Basis:** Source inspection of application composition, engine, entity lifecycle, feature registry, store interface, HTTP/auth integration, business events, and associated design documents. This is a **targeted architectural review**, not a completed build/test run or exhaustive import-graph scan.

**Governing document:** [Architecture Review Principles](architecture-review-principles.md).  
**Scoring:** Critical = security/correctness boundary; High = structural coupling or lifecycle defect; Medium = replaceability/testability debt. Findings distinguish observed violations from design proposals and issues requiring tests.

## Implementation started — 2026-10-20

Changes committed directly to `main` (small, independently reversible commits):

- **A01 (partial):** `RuntimeAuth` no longer accepts the predictable header value `x-mde-bypass-authorization: 1`; the random Workbench token remains supported. The no-login `AUTH_MODE=none` still trusts user-supplied role headers and must be treated as a development mode, not production authentication.
- **A02 (initial correction):** Nested transactions now refuse a different principal ID, role set or bypass mode. `Transaction` holds the initiating bypass mode explicitly. Further identity/delegation tests are recommended.
- **A03 (initial correction):** `Application` now constructs its own `FeatureRegistry` instead of using the exported shared singleton. The engine's standalone default registry remains for backward compatibility and needs separate consideration.
- **A04 (initial correction):** `Application` now exposes `Component.EventOutbox` and `Component.EventConsumers` DI providers; developers can substitute the outbox or consumer adapters independently of `BusinessEvents`. Existing built-in consumers remain defaults; `BusinessEvents` still directly constructs them when used outside the composition root.
- **Regression tests added:** `packages/runtime/test/architecture-boundaries.test.js` exercises predictable bypass, registry isolation and nested transaction identity.
- **Validation status:** GitHub file updates committed; tests/build were **not executed** by this review session. These are initial changes, not a claim that all violations are fixed.

Follow-up: run `npm test`, `npm run build` and scenario tests; fix any regressions before proceeding with remaining architectural items. Address A05 (store-to-engine error dependency) and full plugin composition next.

---

## Batch implementation update — 2026-10-20

This follow-on batch was committed on `main`:
- Moved shared runtime errors to `src/contracts/errors.ts`, with backward-compatible exports from `engine/errors.ts`. `Store.ts` now imports neutral contracts, removing its direct engine dependency (A05).
- A standalone `Engine` now receives a fresh default `FeatureRegistry`, avoiding a shared global registry default (A03).
- The application composition root creates default `HandlerConsumer` and `WebhookConsumer` and passes them via `Component.EventConsumers`; the events component respects explicitly supplied consumers, retaining standalone fallback behavior (A04).
- `Application.start()` attempts cleanup after partial initialization failure; `stop()` attempts all cleanup steps even when one fails (A08).
- Added a regression architecture assertion that the persistence port does not import from the engine.

**Validation limitation:** Changes were committed remotely through GitHub. This session did not run `npm run build`, `npm test`, or the end-to-end scenarios; no CI status checks were reported for the inspected commit. Do **not** treat the batch as test-validated.

**Still open (not implemented by this batch):** container parallel-resolution robustness (A09); fully typed Feature extension registration (A10); strict provider selection for arbitrary storage adapters by config ID and package registration (A06); comprehensive Engine/EntityClass responsibility refactoring (A07/A11); full application-scoped logger isolation (A12); BPMN adapter implementation (A14); complete security hardening beyond the bypass-header correction; and complete conformance tests for every adapter. These changes require additional implementation and runtime validation, not only documentation.

---

## Additional implementation — 2026-10-20

- Fixed DI container's global-resolution-stack issue by using per-async-chain `AsyncLocalStorage` cycle detection. Added concurrent-resolution and real-cycle regression tests.
- Added a minimal `AdapterPlugin` registration contract (ID, capability, API version, factory) to the existing `Container`, exported publicly. Registration selects providers through the same DI mechanism; duplicate IDs are rejected. No second plugin framework was created.
- Added tests for plugin registration and replacement restrictions after a provider has been resolved.

**Remaining and not claimed complete:** full Store provider selection by configured adapter IDs, typed Feature hook registration, decoupling all Engine responsibilities, lifecycle stage enforcement against arbitrary method overrides, per-application logging isolation, complete BPMN adapter implementation, integration contracts for notifications, all adapter conformance suites and full build/test validation. These need further development and test execution. The GitHub environment used for these source updates cannot run the repository's local Node build; no CI check result has been confirmed.

---

## Extended implementation batch — 2026-10-20

The following changes were committed to `main` after the earlier batches:

- **Plugin selection and disposal:** `Container` now registers multiple adapters by ID and capability, selects one explicitly via `selectPlugin(capability, id)`, and disposes instantiated providers in reverse resolution order while continuing after individual failures. `Application` reads optional `MDE_ADAPTERS` JSON mappings at startup after application plugin registration and before component resolution, and disposes additional adapters on shutdown.
- **Entity construction:** `EntityClassFactory` is an injectable, core-owned interface; `DefaultEntityClassFactory` carries entity/Feature implementation assembly. The engine delegates entity construction, and the application binds a replaceable factory component.
- **Logging:** `Logger` accepts a sink, derived context loggers preserve it, and the application injects scoped loggers into its engine and event dispatcher. HTTP request logging carries the application's own log-level; `Application` no longer sets process-global logging defaults at startup. Legacy standalone logging remains for backward compatibility.
- **Security:** Development-only `AUTH_MODE=none` refuses non-loopback host binding. Nested transactions additionally compare owned-record scope, not just principal ID, role names and bypass mode.
- **Initialization:** Events/subscriptions prepare before the HTTP listener accepts requests; startup-failure cleanup and shutdown now include registered adapters.
- **Optional process-engine port:** Introduced vendor-neutral `ProcessEngine` type contract and reserved `Component.ProcessEngine` for an injected adapter, without importing a BPMN vendor into core.
- **Validation infrastructure:** Added `.github/workflows/architecture-ci.yml` to run `npm ci`, build and tests on pushes to `main` and pull requests. Added regression checks for DI resolution, plugin selection/disposal, scoped loggers, factory injection, transaction ownership and bypass behavior.

**Verification status:** Source changes and test definitions were committed using GitHub. A successful build/test execution was **not observed**: the current environment cannot clone/run the project locally and the available GitHub checks endpoint returned no statuses for inspected commits. Until CI succeeds, this is a submitted code batch rather than a verified release.

**Not yet a full process integration:** The `ProcessEngine` port is an interface; no concrete BPMN Server adapter, process-state persistence integration, or end-to-end workflow scenarios have been built in this review. Remaining architecture-level work includes making mandatory EntityClass lifecycle orchestration non-overridable, full adapter-specific conformance suites, and verifying default/store customization with actual applications. Avoid describing these as completed.

---

## Latest direct implementation changes — 2026-10-20

- Applications may select an installed adapter by configuration: `MDE_ADAPTERS='{"store":"some.store.adapter","eventOutbox":"some.outbox"}'`, after registering the corresponding adapter IDs in `Application.configure(c)`. Actual capabilities must be implemented by their respective port interfaces.
- `Container.dispose()` shuts down custom providers in reverse construction order (best-effort aggregation of disposal errors); the application invokes it after closing built-in HTTP, event and store components.
- The operation engine delegates Entity Class construction to `EntityClassFactory`, injected through `Component.EntityFactory`.
- The application-specific logging sink and per-request level remove process-global log target and level mutation from normal Application startup.
- The runtime defines a vendor-neutral `ProcessEngine` port and the optional `Component.ProcessEngine` capability. **This is NOT an implemented BPMN Server adapter**.
- Core EntityClass, Transaction, work contribution and storage files use neutral error contracts instead of importing engine errors.
- Build/test execution remains **unverified**; GitHub check-status queries returned no status information, and the sandbox could not clone GitHub. GitHub Actions `architecture-ci.yml` is committed but its successful execution has not been observed.

**Remaining architectural blockers to a fully verified release:** enforce non-bypassable EntityClass operation lifecycle even when overridden; implement BPMN Server adapter and process execution integration (separate functional scope); run and pass CI/build/tests; expand adapter conformance tests. Do not label the refactoring finished until these checks and implementations are complete.

---

## Lifecycle enforcement follow-on — 2026-10-20

- The default Entity Class factory wraps create/update/transition/delete calls. The base `EntityClass` records completion of the mandatory lifecycle, and the wrapper refuses a subclass override that returns without completing the base lifecycle. A refused call is inside the engine transaction and rolls back.
- Added a regression test for a deliberately unsafe `create` override. This is stronger than relying on the developer to remember `super`; custom hooks remain the preferred extension mechanism.
- `EntityClass.custom` uses `ctx.tx.run` for its modeled update/create operations, keeping cross-entity changes inside authorized execution paths.
- This guard enforces the standard factory path. It is not an isolation sandbox against intentionally malicious in-process JavaScript, and custom adapters still require reviewed trust boundaries.

**Release gate:** The new CI workflow must demonstrate a passing build, runtime tests, auth tests, and scenario tests where applicable. Those results have not been retrieved/verified here. The BPMN Server-specific adapter and its datastore/definitions mapping remain future implementation, rather than an accomplished part of this architecture refactor.

---

## Executive conclusion

The current main branch has made meaningful progress beyond the earlier review: `Application` and `Container` now exist, `Authorizer` and `Store` contracts exist, authentication is in a separate `@ai-mde/auth` package with Node/Nest adapters, business events have outbox/consumer abstractions, and cross-entity creates from `EntityClass.custom` now use `ctx.tx.run`. **Preserve these improvements.** The remaining work is to make contract boundaries strict and plugin replacement reliable without multiplying abstractions.

## Findings register

| ID | Priority | Status | Evidence | Problem | Recommended correction |
|---|---|---|---|---|---|
| A01 | **Critical** | Observed, requires security verification | `src/auth/RuntimeAuth.ts:55-60`; `src/engine/Caller.ts:5-13`; `src/engine/Engine.ts:167-170` | In non-local modes, a request with bypass header `1` can select bypass; engine trusts `Caller.bypass`. Whether exposed depends on deployment/auth mode and network access. CORS is not an authorization boundary. | Eliminate remote/client-selectable bypass. Require a separate explicit development-only trust boundary; use non-forgeable internal system credentials for privileged jobs; add negative penetration tests for all modes. |
| A02 | **High** | Observed | `src/engine/Engine.ts:214-221` | Nested `transaction(caller, …)` joins an existing transaction without checking supplied caller/principal identity. | Reject a mismatched principal or require a separately audited delegation API; test nested and cross-entity commands. |
| A03 | **High** | Observed | `src/features/FeatureRegistry.ts:10-55`; `src/app/Application.ts:178` | Registry constructs concrete built-in feature classes and is exposed as a shared mutable singleton. Per-application replacement exists via `configure`, but default installation is still statically coupled. | Supply built-in Feature registrations from the composition root; instantiate a registry per application; introduce a minimal feature contribution contract rather than a large plugin framework. |
| A04 | **High** | Observed | `src/events/BusinessEvents.ts:10-16,47-56` | `BusinessEvents` creates concrete `StoreEventOutbox`, `HandlerConsumer` and `WebhookConsumer`, also falls back to `process.env`. A replacement webhook/outbox must work around internal construction. | Inject `EventOutbox`, consumer implementations, and configuration; compose defaults in `Application`. Keep dispatch/recording free of provider-specific imports. |
| A05 | **High** | Observed | `src/store/Store.ts:3,7-17` | Store abstraction imports `../engine/errors.ts`: dependency points from persistence port to execution concern. | Move shared conflict/error semantics to a neutral contracts/errors module; let adapters translate provider errors. |
| A06 | **High** | Observed | `src/app/Application.ts:151-220`; `src/store/index.ts:10-26` | `Application` is an existing composition root (good), but persistence selection recognizes only built-in JSON/Postgres and calls their constructors via `createStore`. | Allow registered `Store` providers by capability ID; keep JSON/Postgres as provided defaults. Custom adapters selected only in composition. |
| A07 | **High** | Observed | `src/engine/Engine.ts:60,68-100` | Engine creates logger, rules, entity implementations and runtime-contributed classes, despite receiving injected store/authorizer/features. Factory and orchestration responsibilities are intertwined. | Move entity construction and contributed-class resolution into a factory/registry passed to engine; retain Engine as single operation façade; inject logging/rules where tests or replacement warrant it. |
| A08 | **High** | Observed, needs failure tests | `src/app/Application.ts:112-150` | `start()` sets started flag before awaited initialization and starts HTTP before event dispatcher. A failure can leave partial resources; cleanup on failed startup is not in an explicit finally/catch. | Wrap startup with rollback/cleanup, start consumers before accepting requests when required, and add injected-adapter-failure tests. |
| A09 | **Medium** | Observed | `src/app/Container.ts:9-45` | Minimal DI is a strength, but `#making` is one global stack of in-progress names. Parallel independent resolutions can be mistaken for cycles. | Prefer sequential root initialization or a resolution-local dependency path; test parallel `get` calls and circular dependencies. No heavyweight DI framework needed. |
| A10 | **Medium** | Observed | `src/features/Feature.ts:22-30` | Feature contract accepts `any` for model and config and mutates concrete `EntityClass` via `initHooks`. | Introduce typed feature configuration and a narrow hook-registration interface; keep existing lifecycle semantics. |
| A11 | **Medium** | Observed | `src/engine/Engine.ts:20-34,68-100,338-400` | Engine spans operation orchestration, entity factory, rule dispatch and use-case coordination. | Separate responsibilities internally only where it reduces coupling; avoid gratuitously exporting numerous services. |
| A12 | **Medium** | Observed | `src/app/Application.ts:155-160`; `src/engine/Engine.ts:21,60` | Logging configuration uses process-global services and Engine constructs its Logger. Isolation of simultaneous applications/tests is weak. | Inject application-scoped logger and sinks; correlation context may remain request-scoped. |
| A13 | **Medium** | Observed | `src/app/Application.ts:86-97` and `src/app/Container.ts:49-54` | Application-wide lookup via `this.container.resolved` is practical at composition boundary but would become service locator coupling if copied into domain/plugins. | Permit container use at startup only; application services and plugins receive explicit constructor ports. |
| A14 | **Medium** | Proposed / verify implementation | `docs/Process_Management_Architecture.md` | BPMN adapter separation is explicitly designed, but proposed architecture must not be scored as production integration. | Establish core-owned `ProcessEngine` port and BPMN adapter conformance tests before introducing a provider dependency. |
| A15 | **Medium** | Observed improvement | `src/entity/EntityClass.ts:153-160` | Cross-entity `custom` create **now** goes through `ctx.tx.run`; an earlier bypass identified in an older revision is fixed at this call site. | Retain and test this invariant for every mutation path, including plugin and background execution. |
| A16 | **Medium** | Observed improvement | `packages/auth/src/index.ts`; `docs/authentication.md` | Auth is already isolated as `@ai-mde/auth` with declared `Authenticator` and Node/Nest adapters. | Preserve; test substitutability and ensure the runtime depends on the stable contract rather than implementation details. |

Paths in the table are relative to `packages/runtime/` unless beginning with `packages/` or `docs/`. Line numbers refer to the inspected snapshot on main and may drift after subsequent commits.

## Component and dependency map (observed)

```text
app/Application
   -> app/Container [providers]
   -> meta/load
   -> store/createStore -> JsonStore or PostgresStore
   -> auth/RuntimeAuth -> @ai-mde/auth and @ai-mde/auth/node
   -> events/BusinessEvents -> concrete outbox, handlers, webhook
   -> engine/Engine -> Authorizer interface + default GrantAuthorizer
                    -> FeatureRegistry + static built-ins
                    -> RuleBook, Logger, EntityClass factory, work classes
                    -> Store interface
   -> http/HttpApi -> routes -> Engine

entity/EntityClass -> EntityHost contract -> Engine
                   -> lifecycle handler registry
store/Store interface -> engine/errors  [REVERSE DEPENDENCY]
```

**Strong boundaries to preserve:** Store interface and dual adapters; Auth package/adapter split; Authorizer interface; EntityHost interface; transactional outbox abstraction; central Application composition root; transaction gateway for custom cross-entity work.

**Key target correction:** the Core must reference ports; provider registration and concrete constructors must be held at Application composition/plugin adapter layer. Runtime operations and business models must not depend on provider class names.

## Plugin/adapter inventory and target contracts

| Capability | Current interface / implementation | Assessment / next action |
|---|---|---|
| Persistence | `Store`; JSON, PostgreSQL | Existing port; make registration and selection extensible; eliminate engine error import |
| Authorization | `Authorizer`; `GrantAuthorizer` | Existing port; preserve; verify get/list/count/relationship restrictions |
| Authentication | `@ai-mde/auth` `Authenticator`; Node/Nest adapters | Good separation; fix bypass and ensure runtime binding is replaceable |
| Feature realization | `Feature`, `FeatureRegistry`; built-in classes | Replace singleton/default hardwiring with per-app registrations; typed registration port |
| Business event storage | `EventOutbox`; `StoreEventOutbox` | Existing port; stop building implementation inside `BusinessEvents` |
| Business event delivery | `Consumer`, `WebhookConsumer`, `HandlerConsumer` | Existing consumer boundary; inject consumer registrations |
| Logging | `Logger`; global logging services | Introduce scoped logging port/sink injection |
| Process execution | BPMN architecture proposal | Create `ProcessEngine` capability port; BPMN engine as replaceable adapter |
| Notification delivery | planned event consumers | `MailSender`/notification transport port; templates separate from transport |
| HTTP serving | `HttpApi`; Node `http` | Treat as inbound adapter; operation API remains independent of HTTP |

For every capability: specify operations, required behavior, error translation, lifecycle, cancellation/timeouts when applicable, version compatibility, and shared conformance tests. Not every internal class needs a new interface; only stable boundaries and meaningful variation points do.

## Recommended correction sequence

**P0 — Guarantee correctness:** A01 authorization bypass, A02 transaction principal integrity; add negative tests and preserve the now-correct cross-entity gateway (A15).

**P1 — Make replacement reliable:** A03/A04/A05/A06; use existing `Application.configure(Container)`, `Store`, `Consumer`, `EventOutbox`, `Feature` wherever suitable instead of inventing a second plugin manager.

**P2 — Lifecycle and testability:** A08/A09/A12; cover startup failures, parallel resolution, disposal, and scoped logs.

**P3 — Reduce responsibility drift:** A07/A10/A11/A13/A14; split only justified modules and define BPMN adapter contract before implementation.

## Architectural acceptance tests

1. A fake `Store`, `EventOutbox`, `Consumer`, `Authenticator`, `Authorizer` and process adapter can be supplied with no core file edits.
2. Multiple applications created in the same Node process do not share mutable Feature registrations or logging settings unexpectedly.
3. Architecture import checks reject `store -> engine`, `core -> adapter/vendor`, and `domain -> http` dependencies.
4. Unauthorized cross-entity commands and direct entity extension paths do not write data.
5. Nested caller identity mismatches are rejected; savepoints preserve the originating principal.
6. An unauthenticated remote request cannot enable bypass by selecting headers, query parameters or role names.
7. Startup failures dispose already-started adapters and never leave a listening half-initialized server.
8. A replacement store and event consumer pass the same reusable behavioral contract suite.
9. A Process Management adapter can be swapped without touching runtime, work-item, or domain code.
10. A new application Feature can be installed/replaced through registration without changing Engine or EntityClass source.

## Review completeness and limitations

This is a code-grounded targeted review of the above files and selected designs. It **does not** claim all repository files, import edges, deployment modes, adapters or test suites were examined, and no build or tests were run in this review. Before implementing changes, validate each high-risk finding against tests and exercise the runtime end-to-end. In particular, verify whether a production deployment can receive bypass headers and whether application policy prevents AuthMode.None outside local development. Do not conflate a demonstrated risky code path with a confirmed live exploit.

**Decision requested:** Approve the principles and issue ordering; then work on corrections in small isolated changes with conformance tests. Do not rewrite the runtime or introduce a heavyweight container.
