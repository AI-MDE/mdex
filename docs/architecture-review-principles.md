# MDEX Architecture Review — Principles and Acceptance Criteria

**Status:** Draft for review  
**Scope:** `AI-MDE/mdex` main branch — runtime, authentication, features, integration providers, application code  
**Purpose:** Agree on enduring architecture rules **before** proposing refactors. This is a normative review baseline, not a claim that the current implementation already complies.

## 1. Architectural goal

MDEX must be a small, comprehensible, extensible application framework. Application developers can replace infrastructure and plug-in implementations without modifying the execution framework or business model. The framework must preserve required lifecycle, security, and transaction guarantees for every entry point.

**Architecture decisions are judged by replaceability, independence, correctness, testability, and simplicity—not by the number of patterns or classes.**

## 2. Non-negotiable principles

1. **Separation of concerns and single responsibility.** Each module has a coherent reason to change. HTTP, configuration, persistence, identity, domain rules, process execution, messaging, logging and vendor-specific integrations are separate responsibilities. A component must not become a catch-all manager.
2. **Dependency inversion.** The framework's core defines the abstractions it needs (ports). Concrete implementations depend on those abstractions; the core does not import or instantiate vendor packages, database clients, mail providers, BPMN engines, or plugin implementation classes. A narrow composition root is the only place that selects and wires concrete adapters.
3. **Ports and adapters for replaceable capabilities.** Every external or optional technology is accessed through a well-defined, versioned capability interface. Plugin vendors and storage engines are replaceable without changes to the core. The adapter maps external types, errors and lifecycle behavior into MDEX contracts.
4. **Dependency injection by default.** Constructor/factory injection supplies collaborators. No hidden global service locators, mutable singleton registries, scattered `process.env` reads, or infrastructure construction inside domain/operation classes. Application-wide defaults may be registered centrally but must be overridable.
5. **Mandatory guarantees cannot be bypassed.** Authorization, validation, transactional consistency, durable audit where configured, and rule evaluation remain under the framework's control. Hooks and plugins may extend defined points but cannot disable a mandatory stage or invoke an unguarded write path.
6. **One execution path for all callers.** HTTP controllers, jobs, CLI commands, BPMN callbacks, business-event handlers, plugins and Entity Classes issue commands through the same application operation boundary. Cross-entity changes use the same boundary and retain the caller's identity and transaction.
7. **Contracts over inheritance.** Favor interfaces and composition. Template Method can structure lifecycle execution, but overriding a method must not permit skipping required framework stages. Keep `EntityClass` extension points narrow.
8. **Transactional integrity.** A Unit of Work owns multi-object changes, locking/optimistic concurrency, commit/rollback and consistent post-commit semantics. Nested operations cannot silently change principals. External side effects use a durable outbox and idempotent delivery where reliability is required.
9. **Security by default.** Authentication produces a trusted principal; authorization executes for every entry path and read shape, including get, list, relationship traversal, aggregate and custom operation. No client-controlled authorization bypass outside an explicitly isolated development mode.
10. **Stable domain and model.** The single executable application model is technology-agnostic; vendor-specific details live in adapter configuration, not business definitions. Architectural requirements and the design model remain separate inputs from runtime implementations.
11. **Observable, predictable lifecycle.** Startup validates configuration and required adapter capabilities; lifecycle order is deterministic; shutdown closes resources in reverse order; errors are translated at boundaries without leaking external provider types.
12. **Testable replacement.** Each port has reusable conformance tests run against default and alternative adapters. Architecture rules are mechanically checked in CI. Switching implementations must not require rewriting framework tests.
13. **Simplicity and minimal framework surface.** Introduce abstractions only for identifiable variation or meaningful separation. Do not add a container, event bus, factory, registry and manager where one clear construct will do. Prefer explicit registrations and documented interfaces.

## 3. Port, plugin, and adapter terminology

- **Port:** a core-owned interface describing a capability in MDEX terms (e.g. `MailSender`, `ProcessEngine`, `AuthenticationProvider`, `RecordStore`).
- **Adapter:** an implementation of a port that translates to a technology (SMTP, external mail API, BPMN server, PostgreSQL, JSON, etc.).
- **Plugin:** an optional installable contribution that registers one or more adapters, policies, handlers or features through a controlled extension contract. A plugin **may contain an adapter**, but these are not synonyms.
- **Feature:** modeled application behavior, with lifecycle points and verification semantics; a Feature implementation may itself use an injected port. Feature catalogs must not bind the model to a specific vendor.
- **Composition root:** the one startup boundary that chooses plugins/adapters, validates registrations, constructs services and owns disposal.

A plugin is replaceable only if application behavior continues through the port with no concrete import or provider-specific type outside the adapter/composition layer. Swapping to another implementation may involve changing configuration and installing an adapter, not editing the framework.

## 4. Dependency direction

```text
Entry adapters (HTTP, CLI, jobs, inbound webhooks)
                   |
                   v
         Application operation boundary
             |            |
             v            v
      Domain/model      Port interfaces
                           ^
                           |
                 Plugin-provided adapters
          (SQL, JSON, auth, mail, BPMN, storage ...)
                   
Composition root wires everything; only there are implementations selected.
```

Dependencies point inward toward contracts and domain behavior. Runtime orchestration may depend on port interfaces, never on concrete adapters. Plugins must not depend on HTTP internals or on one another's concrete implementations; coordination occurs via contracts and explicit events.

## 5. Plugin contract and lifecycle

Every plugin registration should declare: unique ID, version, capability/port implemented, adapter factory, configuration schema, required capabilities/dependencies, compatibility/contract version, and optional startup/stop hooks. Initialization order follows declared dependencies; cycles, duplicate default bindings and missing required capabilities are startup errors. Optional capability absence must have an explicit result (disabled or supported fallback), never silent partial implementation.

Configuration is validated once at startup; secrets are not exposed in model definitions or logs. Dependencies enter plugin factories explicitly. Plugins cannot mutate core registry state after startup without a deliberate hot-reload contract.

Extension callbacks have an explicit execution phase, ordering, error behavior, transaction context and permitted side effects. Asynchronous callbacks are awaited when required. After-commit integrations do not falsely claim a committed transaction was rolled back.

## 6. Example: interchangeable mail providers

```ts
// Core-owned capability contract; no SMTP or provider-specific classes here.
export interface MailSender {
  send(message: MailMessage): Promise<DeliveryReceipt>;
}

// Composition root: selection happens here, not in domain or runtime logic.
services.register<MailSender>("mail", () =>
  config.mail.provider === "smtp"
    ? new SmtpMailAdapter(config.mail.smtp)
    : new ApiMailAdapter(config.mail.api)
);

// Application code speaks only to the port.
await mailSender.send(notification);
```

The same design applies to authentication, process management/BPMN, event transport, notification templates and storage. For reliable business notifications, application code records an outbox message in its transaction; a dispatcher later calls `MailSender` and retries safely.

## 7. Boundaries to enforce

| Boundary | Allowed | Not allowed |
|---|---|---|
| HTTP adapter → operations | Map request/principal; call application service | Business decisions and direct store writes |
| Engine → persistence | `RecordStore` / Unit of Work interface | `PostgresStore` / database-driver import |
| Domain/entity behavior → others | Operation gateway; contextual ports | Direct other-entity class writes that skip guards |
| Core → plugins | Core-defined capability interface and registration metadata | Import concrete plugin or vendor SDK |
| Plugin → core | Implement port, contribute declared extension | Mutate transaction/security internals |
| Integrations → system | Inbound adapter translates callback into authorized command | Direct callback invokes internal runtime objects |
| Features → lifecycle | Registered constrained handlers | Override mandatory authorization/validation |
| Composition root → concrete implementations | Construct/wire/configure/dispose | Business-rule execution |

## 8. Verification and review method

Classify findings as: **Compliant**, **Violation**, **Incomplete / proposed only**, or **Needs evidence**. Cite exact files and lines; distinguish current `main` implementation from design docs. Do not call a planned interface implemented until verified.

Minimum automated acceptance criteria:
1. Import-boundary tests fail on core → vendor/plugin implementation and storage → engine dependencies.
2. The same core tests run using a fake implementation for every required port.
3. A plugin can be exchanged by a configuration/registration change alone, with no framework source modifications.
4. A missing, incompatible, duplicate or circular plugin registration fails clearly at startup.
5. An application-specific Entity Class and plugin cannot bypass validation, authorization or transaction handling.
6. HTTP, internal, process callback and job entry paths obey the same operation checks.
7. Nested and cross-entity operations retain transaction and principal invariants.
8. Alternative persistence adapters pass common transaction, concurrency, history and rollback tests.
9. Plugin initialization failure cleans up initialized resources; orderly shutdown disposes adapters.
10. Events delivered after commit have retry/idempotency tests; failures cannot change committed DB outcome.

## 9. Initial review observations (not exhaustive)

Inspected on `main`:
- `packages/runtime/src/features/FeatureRegistry.ts` constructs default Feature implementations inside the registry and exports a global `featureRegistry`. **Review:** split plugin/feature discovery from composition; enable explicit injection while keeping safe defaults.
- `packages/runtime/src/features/Feature.ts` exposes broad `any` configuration and an `EntityClass`-coupled `initHooks`. **Review:** strengthen typed extension contracts without unnecessarily duplicating the lifecycle API.
- `packages/runtime/src/store/Store.ts` imports errors from `../engine/errors.ts`. **Violation:** persistence port depends on an outer execution concern; move errors to a neutral contract boundary.
- The architecture overview (`docs/runtime-application-architecture.md`) distinguishes built versus proposed components. **Review rule:** test the code, not only architecture promises.
- The runtime already has a `Store` interface and separate JSON/PostgreSQL implementations. **Preserve:** build on this abstraction rather than replace it.

This document establishes the principles first. The next review artifact should be an evidence-based dependency map and prioritized violations register, then a minimal refactoring plan, **without applying code changes before agreement**.
