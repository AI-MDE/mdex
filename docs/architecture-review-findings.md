# MDEX Architecture Review — Main Branch Findings

**Status:** Findings, with their status below (2026-10-20)  
**Repository:** `AI-MDE/mdex`, branch `main`  
**Reviewed:** 2026-10-20  
**Basis:** Source inspection of application composition, engine, entity lifecycle, feature registry, store interface, HTTP/auth integration, business events, and associated design documents. This is a **targeted architectural review**, not a completed build/test run or exhaustive import-graph scan.

**Governing document:** [Architecture Review Principles](architecture-review-principles.md).  
**Scoring:** Critical = security/correctness boundary; High = structural coupling or lifecycle defect; Medium = replaceability/testability debt. Findings distinguish observed violations from design proposals and issues requiring tests.

## Status — 2026-10-20

The corrections were committed to `main` in small steps, then merged with the online-help and work-items branch and **verified there**: `@omnibuilder/auth` 31/31, `@omnibuilder/help` 7/7, `@omnibuilder/runtime` 130/130 (including `test/architecture-boundaries.test.js`), the runtime type-checks, and the root `package-lock.json` is current for `npm ci` (the CI workflow `.github/workflows/architecture-ci.yml` builds and tests every workspace). The CI run on `main` itself is still to be observed.

| ID | Status | What was done |
|---|---|---|
| A01 | **Done** | No constant bypass value (`x-mde-bypass-authorization: 1`) is honoured in any mode; only the Workbench's per-start token. `AUTH_MODE=none` binds to loopback only, unless `AUTH_NONE_ALLOW_NETWORK=1` opts in (warned at start). |
| A02 | **Done** | A nested transaction refuses another principal, role set, owned-record scope or bypass mode (`Transaction.bypass` is fixed at its start). |
| A03 | **Done** | Each `Application`, and a standalone `Engine`, has its own `FeatureRegistry`. A typed Feature contribution contract is A10. |
| A04 | **Done** | `Component.EventOutbox` and `Component.EventConsumers` are composed by the Application; `BusinessEvents` builds its defaults only when used standalone. |
| A05 | **Done** | Errors are neutral contracts (`src/contracts/errors.ts`); the store, entity and work modules no longer import the engine. Checked by an architecture test. |
| A06 | **Partly** | Adapters register by id and capability (`Container.registerPlugin`) and are chosen explicitly (`selectPlugin`, or `MDE_ADAPTERS`); registering one never replaces an existing provider until selected. `createStore` still builds only JSON and PostgreSQL by name. |
| A07 | **Done** | Entity Class construction is the injectable `EntityClassFactory` (`Component.EntityFactory`); the engine's logger is injected. |
| A08 | **Done** | A failed start stops what was made; shutdown continues past a failing step and disposes adapters in reverse order; subscriptions are prepared before HTTP listens. |
| A09 | **Done** | Cycle detection follows each resolution chain (`AsyncLocalStorage`); parallel resolutions are not mistaken for cycles. |
| A10 | Open | Typed Feature configuration and a narrow hook-registration interface. |
| A11 | Open | Engine responsibilities beyond construction (rules, use cases) are still together; split only where it reduces coupling. |
| A12 | **Done** | The Application's logger has its own sink (file and level); the engine and the rule book log through it; a request's log lines carry the application's file and level. No process-global logging is set at start. |
| A13 | Kept | `container.resolved` is used at the composition boundary only. |
| A14 | **Port only** | `ProcessEngine` is a vendor-neutral interface and `Component.ProcessEngine` is reserved; no BPMN adapter exists. |
| A15 | Kept | Cross-entity changes go through `ctx.tx.run`. |
| A16 | Kept | `@omnibuilder/auth` stays its own package with Node and Nest adapters. |
| — | **Added** | The mandatory lifecycle of `create`, `update`, `transition` and `delete` cannot be skipped by an override on the factory path: the base records completion and a wrapper refuses an override that did not call `super`. A sounder form (the engine calling a final method the base owns, rather than wrapping instance methods) is a later improvement; today's guard keys on the call's context, so an override that calls `super` with a derived context is refused. |

---

## Executive conclusion

The current main branch has made meaningful progress beyond the earlier review: `Application` and `Container` now exist, `Authorizer` and `Store` contracts exist, authentication is in a separate `@omnibuilder/auth` package with Node/Nest adapters, business events have outbox/consumer abstractions, and cross-entity creates from `EntityClass.custom` now use `ctx.tx.run`. **Preserve these improvements.** The remaining work is to make contract boundaries strict and plugin replacement reliable without multiplying abstractions.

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
| A16 | **Medium** | Observed improvement | `packages/auth/src/index.ts`; `docs/authentication.md` | Auth is already isolated as `@omnibuilder/auth` with declared `Authenticator` and Node/Nest adapters. | Preserve; test substitutability and ensure the runtime depends on the stable contract rather than implementation details. |

Paths in the table are relative to `packages/runtime/` unless beginning with `packages/` or `docs/`. Line numbers refer to the inspected snapshot on main and may drift after subsequent commits.

## Component and dependency map (observed)

```text
app/Application
   -> app/Container [providers]
   -> meta/load
   -> store/createStore -> JsonStore or PostgresStore
   -> auth/RuntimeAuth -> @omnibuilder/auth and @omnibuilder/auth/node
   -> events/BusinessEvents -> concrete outbox, handlers, webhook
   -> engine/Engine -> Authorizer interface + default GrantAuthorizer
                    -> FeatureRegistry + static built-ins
                    -> RuleBook, Logger, EntityClass factory, work classes
                    -> Store interface
   -> http/HttpApi -> routes -> Engine

entity/EntityClass -> EntityHost contract -> Engine
                   -> lifecycle handler registry
store/Store interface -> engine/errors  [REVERSE DEPENDENCY: fixed, A05: now contracts/errors]
```

**Strong boundaries to preserve:** Store interface and dual adapters; Auth package/adapter split; Authorizer interface; EntityHost interface; transactional outbox abstraction; central Application composition root; transaction gateway for custom cross-entity work.

**Key target correction:** the Core must reference ports; provider registration and concrete constructors must be held at Application composition/plugin adapter layer. Runtime operations and business models must not depend on provider class names.

## Plugin/adapter inventory and target contracts

| Capability | Current interface / implementation | Assessment / next action |
|---|---|---|
| Persistence | `Store`; JSON, PostgreSQL | Existing port; make registration and selection extensible; eliminate engine error import |
| Authorization | `Authorizer`; `GrantAuthorizer` | Existing port; preserve; verify get/list/count/relationship restrictions |
| Authentication | `@omnibuilder/auth` `Authenticator`; Node/Nest adapters | Good separation; fix bypass and ensure runtime binding is replaceable |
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
