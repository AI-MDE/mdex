# MDEX Runtime Lifecycle — Consolidated Architecture

**Status:** Proposed contract, not yet implemented.  
**Scope:** Application lifecycle, transactions, entity operations, validation, Feature hooks, authorization and notifications.  
**Reviewed:** `packages/runtime/src/engine/engine.ts`, `src/features/Feature.ts`, `FeatureRegistry.ts`, `src/store/json-store.ts`, `postgres-store.ts`, `src/engine/authorization.ts` (main, 17 October 2026).

## 1. Architectural principles

1. The **Application** coordinates execution, context and outer transactions.
2. The **Entity Engine** owns guaranteed ordering and mandatory validation.
3. A base **EntityClass** provides overridable **awaited** hooks, always invoked at documented points; an entity with no overrides inherits no-op behavior.
4. The **Store** persists changes atomically. It does not decide business authorization.
5. **Feature** hooks remain framework participants (audit, concurrency, immutability, soft delete, etc.) rather than being replaced by EntityClass methods.
6. **Events** announce outcomes to other components; required in-line decisions are methods.
7. A business transaction may contain many entity operations. Entity hooks fire per operation; transaction hooks fire once per **outermost** transaction.
8. No frontend, HTTP handler, use case, process or EntityClass custom method may bypass mandatory authorization or validation.

## 2. Three lifecycles

### Application initialization (once at startup)
```text
read configuration
  → load executable model
  → schema/reference/feature validation
  → load EntityClasses
  → construct Application, Engine, Features and Store
  → check persistence-schema compatibility
  → expose API and start host
```

Loading requirements in place of an executable design is a development compatibility mode. Production execution should require a validated design with a versioned model-schema contract.

### Outer transaction lifecycle
```text
Application.execute(command / use case)
  → establish trusted ExecutionContext
  → beforeTransaction()        [await; reject before BEGIN]
  → BEGIN / establish transaction in context
  → execute one or many entity operations
  → beforeCommit()             [await; reject causes ROLLBACK]
  → COMMIT
  → afterCommit()              [post-commit; cannot undo COMMIT]
  → afterTransaction(committed)

On failure before commit:
  → ROLLBACK
  → afterRollback(error)
  → afterTransaction(rolledBack)
```

**Critical timing:** `afterTransaction` means the transaction has completed, whether committed or rolled back. It is *not* a mutation hook running before commit. Use separate `beforeCommit` and `afterCommit` names to remove ambiguity. If `beforeTransaction` rejects, report `notStarted`; do not claim that rollback occurred. Nested transactions/savepoints do not fire outer transaction hooks again. An `afterCommit` failure cannot make the committed operation fail retroactively; use logging/retries or a transactional outbox for reliable external effects.

These hook names describe the proposed Application/transaction coordinator interface. **They were not found as named hooks in the reviewed current runtime implementation**; `store.transaction` itself is implemented.

### Entity query lifecycle
```text
resolve EntityClass, entity model and authenticated principal
  → prepare query
  → apply mandatory authorization/visibility restrictions
  → EntityClass.beforeQuery(context, query)  ★ mandatory extension point
  → intersect any additional restrictions
  → Store query
  → protected projection / result restrictions
  → EntityClass.afterQuery(context, result)
  → return
```

`beforeQuery` must be awaited and run for **list, get by ID, search, count, exports, relationship lookups and reads invoked by application logic**. Query restrictions are cumulative; an override cannot remove mandatory security conditions. No caller-controlled header or code path may turn off authorization. The EntityClass receives policy-aware data access, not unrestricted public access to `Store.all`/`Store.get`. The implementation of WHERE predicates belongs below this lifecycle contract.

### Entity create lifecycle
```text
start/join transaction → authorize create
  → build candidate (input, generated key, defaults)
  → EntityClass.beforeCreate(candidate) [may normalize/enrich]
  → mandatory validation on FINAL candidate
       known/writable attributes
       required/non-null fields and data types
       valid references and relationship constraints
       modeled operation preconditions and business rules
       uniqueness, immutable/audit/concurrency Feature checks
  → EntityClass.validate(candidate, create) [additional rules]
  → mandatory revalidation if any hook is permitted to mutate
  → Store.insert and audit in same transaction
  → EntityClass.afterCreate(persisted) [inside transaction]
  → outer beforeCommit → commit → afterCommit
```

**Required fields belong to mandatory framework validation on the final candidate, after defaults and before-save transformations, before the write.** They are not application callbacks. An EntityClass can add constraints, not waive a required field. Database `NOT NULL` / FK constraints provide independent protection.

### Entity update / patch lifecycle
```text
start/join transaction → get existing → authorize current and proposed scope
  → merge patch into complete candidate
  → EntityClass.beforeUpdate(current, candidate, patch)
  → validate final COMPLETE candidate (including required fields)
  → EntityClass.validate(candidate, update)
  → apply optimistic concurrency and atomic conditional Store.update
  → EntityClass.afterUpdate(previous, persisted) [inside transaction]
  → outer commit lifecycle
```

An omitted PATCH field retains the stored value; explicitly setting a required field to null or blank fails. Validation must run against the **whole resulting record**, not only fields present in the patch. Cross-record invariants require appropriate transaction isolation/locking or database constraints to avoid concurrent bypasses.

### Delete lifecycle
```text
start/join transaction → load and authorize
  → EntityClass.beforeDelete(current)
  → evaluate restrict/cascade/soft-delete model policy
  → validate any replacement soft-deleted record
  → persist deletion or transformed record and audit
  → EntityClass.afterDelete(previous) [inside transaction]
  → outer commit lifecycle
```

### Transition lifecycle
```text
start/join transaction → load and authorize
  → check transition is legal from current state
  → EntityClass.beforeTransition(current, transition)
  → construct candidate new state
  → validate FINAL state and any other affected attributes
  → atomic write → EntityClass.afterTransition()
  → outer commit lifecycle
```

Custom operations that modify records must use the same entity write pipelines. Use-case steps run inside one outer transaction, so a failing step rolls back earlier steps.

## 3. Proposed base EntityClass interface

```typescript
class EntityClass {
  async beforeQuery(ctx, query) {}
  async afterQuery(ctx, results) {}

  async beforeCreate(ctx, draft) {}
  async beforeUpdate(ctx, current, draft, patch) {}
  async beforeDelete(ctx, current) {}
  async beforeTransition(ctx, current, transition) {}

  async validate(ctx, finalRecord, action) { return []; }

  async afterCreate(ctx, record) {}
  async afterUpdate(ctx, previous, record) {}
  async afterDelete(ctx, previous) {}
  async afterTransition(ctx, previous, record) {}
}
```

The Engine dispatches these unconditionally to the appropriate entity instance. `before*` may reject or modify only explicitly permitted fields; `validate` returns typed violations and is read-only. `after*` methods here run **after a database write but before commit**; no external side effects should be triggered directly. Application-wide post-commit effects belong in `afterCommit` or an outbox.

Existing `app/backend/app.ts` code-rule exports can be adapted to this contract incrementally; do not force subclasses for entities with only declarative behavior.

## 4. Application transaction hooks

```typescript
interface TransactionLifecycle {
  beforeTransaction(ctx): Promise<void>;
  beforeCommit(ctx): Promise<void>;
  afterCommit(ctx, outcome): Promise<void>;
  afterRollback(ctx, error): Promise<void>;
  afterTransaction(ctx, status: "committed" | "rolledBack" | "notStarted"): Promise<void>;
}
```

**Ownership:** the transaction coordinator, not the EntityClass. A read query normally need not create a write transaction merely to run `beforeQuery`. Transaction context carries principal, correlation ID, logger, transaction handle and trusted authorization-aware data access. A handler must not be able to re-enter the outer transaction lifecycle recursively.

## 5. Existing implementation: exact gaps

| Current implementation | Proposed change |
|---|---|
| `doCreate` checks `spec.required` while constructing a record, before `FeatureRegistry.beforeCreate`. | Centralize validation after all permitted pre-save transformations. |
| `doUpdate` checks required only on attributes in the incoming patch before `FeatureRegistry.beforeUpdate`. | Validate the entire resulting record after merging and transformations. |
| `Feature` exposes `beforeCreate`, `beforeUpdate`, `beforeDelete`, `beforeTransition`, and `visible`. | Preserve Feature hooks, define ordering relative to EntityClass hooks and validation. |
| EntityClasses currently export named code-rule functions loaded by `src/meta/load.ts`. | Add actual base EntityClass lifecycle dispatch, retaining a compatibility adapter. |
| `store.transaction()` wraps create/update/delete/run/use-case; nested transactions are supported. | Add Application-owned beforeTransaction/beforeCommit/afterCommit/afterRollback/afterTransaction hooks. |
| `list`, `get`, and operation-based reads have different direct Store paths; entity rule methods also access Store directly. | Route application reads through one authorized query lifecycle and `beforeQuery`. |
| Role authorization is checked at operation level; conditional filters are not universally installed. | Mandatory authorization filter followed by optional EntityClass restrictions. |

The implementation presently checks modeled business rules and constraints **before** several Feature pre-write hooks. A canonical ordering must remove the risk that a transformation happens after the final validation. Feature hooks that control write mechanics (e.g., optimistic concurrency) must still run within the transaction at their documented stage.

## 6. Hook ordering and rollback contract

| Hook/stage | Frequency | May reject? | Transaction state |
|---|---|---|---|
| beforeTransaction | Once per outer write transaction | Yes | Not started |
| beforeQuery | Every application query | Yes | Query context |
| beforeCreate/Update/Delete/Transition | Per entity operation | Yes | Open |
| Mandatory validation + entity validate | Every resulting write | Yes | Open |
| afterCreate/Update/Delete/Transition | Per successful write | Yes: roll back | Open |
| beforeCommit | Once per outer transaction | Yes: roll back | Open |
| afterCommit | Once after successful commit | Cannot roll back | Committed |
| afterRollback | Once after failed transaction rollback | No | Rolled back |
| afterTransaction | Once after completion | No | Closed |

No hook is allowed to bypass mandatory invariants. Hooks must have deterministic order; errors from in-transaction hooks roll back. External notifications occur only after commit.

## 7. Required acceptance tests

1. Manager's `Employee.beforeQuery` narrows access consistently for list, get, relationship, count and application-code reads.
2. Required fields are validated **after** defaults and permitted transformations; omitting required fields on create fails when still missing.
3. PATCH leaves omitted required fields intact but refuses nullifying them.
4. Both Feature and EntityClass pre-hooks run in a fixed order; mandatory validation cannot be skipped.
5. ProjectAssignment business-rule refusal persists neither record nor audit history.
6. A multi-step use case rolls back all steps on failure, while transaction hooks run once.
7. Entity after-hook failure before commit causes rollback; post-commit notification failure never falsely reports rollback.
8. Soft delete, state transitions and custom operations all use the same validation pipeline.
9. Both JSON and PostgreSQL pass concurrency and business-invariant tests.
10. Runtime packaged from npm works with HR-Prototype X without dependency on MDE CLI.

## 8. Architectural decision

**Choose guaranteed awaited EntityClass methods for behavior interception.** Keep mandatory checks in Engine; use Application-level methods for transaction lifecycle; reserve events for notifications/integration. All entry points converge on the same query and command pipeline. This document deliberately specifies *where* hooks fire and what they guarantee, not SQL or transport plumbing.

## 9. Final design: Feature-owned dynamic handler registration (MDEX realization)

This section **supersedes the earlier suggestion that the loader statically maps Features to lifecycle events or that EntityClass inheritance is the sole extension mechanism**. The portable contract is maintained in [MDE](https://github.com/AI-MDE/mde/blob/docs/portable-lifecycle-contract/docs/portable-application-lifecycle.md); this section specifies only the **MDEX realization**.

**At entity initialization:**
1. Entity Loader creates a runtime entity object with an initially empty, private lifecycle handler table.
2. Loader resolves the entity's **enabled Features** from the executable model, along with runtime implementations and configuration.
3. Loader calls **each enabled Feature's `initialize(entity, config)`** exactly once for that entity. This is the only registration orchestration the loader knows.
4. Each Feature calls `entity.addHandler(event, callback, options?)` for the specific lifecycle points it requires. There is **no loader-owned Feature-to-event mapping**.
5. Application EntityClass behavior may register through the same `addHandler` interface, if provided. Base EntityClass and Feature realizations share one runtime dispatch system.
6. After initialization, validate supported event names, order/constraints, and freeze the handler table for request processing. No partial entity initialization becomes visible.

```ts
// Illustrative interface: API not yet implemented
interface RuntimeEntity {
  addHandler(
    point: LifecyclePoint,
    callback: (ctx: LifecycleContext) => Promise<void> | void,
    options?: { priority?: number; owner?: string },
  ): void;
  executeHandlers(point: LifecyclePoint, ctx: LifecycleContext): Promise<void>;
}

class AuditFeature {
  initialize(entity: RuntimeEntity) {
    entity.addHandler("beforeCreate", ctx => this.beforeCreate(ctx), { owner: "audit" });
    entity.addHandler("beforeUpdate", ctx => this.beforeUpdate(ctx), { owner: "audit" });
    entity.addHandler("beforeDelete", ctx => this.beforeDelete(ctx), { owner: "audit" });
  }
}

async function loadEntity(definition, enabledFeatures) {
  const entity = new RuntimeEntityImplementation(definition);
  for (const feature of enabledFeatures) await feature.initialize(entity);
  entity.sealHandlers();
  return entity;
}
```

**At execution:** the Engine calls `await entity.executeHandlers("beforeQuery", ctx)`, etc., at the defined lifecycle boundaries; dispatch is a direct iteration over cached function references. No Feature discovery, reflection, or policy lookup is required for handler *registration* on each request. Callbacks are awaited, ordered, and can reject within the transaction.

**Critical distinction:** registration is fully dynamic; execution points are deliberately **fixed and guaranteed** by the Engine. Feature registration must not be the only way required-field validation, mandatory authorization, or transaction guarantees happen. In particular, security predicates must be irrevocably composed with any Feature-contributed query restrictions.

**Scopes:** entity handlers live on runtime entity objects; outer transaction handlers belong to the Application instance and use the same conceptual `addHandler/executeHandlers` mechanism with a different owner and frequency. The application-level Feature may initialize its handlers at Application construction. Handler lists belong to runtime state, **not persisted design metadata**.

**Determinism:** preserve stable Feature order by model/registry order plus optional explicit priority; make dependencies/order conflicts startup errors. Each callback receives the entity-specific configuration and its own identity for diagnostics. A Feature that holds mutable request state must place it in `LifecycleContext` rather than on a singleton handler instance. Document error propagation and post-commit exception handling separately.

## 10. NestJS realization (same portable contract)

NestJS does **not** require the MDEX runtime's entity loader or a shared MDEX superclass. MDE generates an application service/query pipeline that invokes lifecycle hooks through Nest providers. The providers can register callbacks in a generated registry or be composed explicitly by dependency injection. The precise mechanism may differ, but **the lifecycle sequence, authorization guarantees, validation order, transaction timing and acceptance tests are identical**.

```text
NestJS HTTP controller / scheduled job / process handler
                  ↓
         Application service
                  ↓
       Trusted execution context
                  ↓
      BeforeQuery / write pipeline
        (Nest provider handlers)
                  ↓
     Domain validation + policy
                  ↓
       Repository / unit of work
                  ↓
              Database
```

Use Nest guards/pipes/interceptors when helpful for inbound HTTP validation/authentication, but **not as the sole enforcement point**: those are not automatically executed for internal calls, scheduled jobs or process callbacks. `beforeQuery` must occur at the common service/repository access boundary. Required-field checks must run against the final candidate regardless of whether a controller invoked the service.

**MDE Method separation:** [technology-independent lifecycle contract](https://github.com/AI-MDE/mde/blob/docs/portable-lifecycle-contract/docs/portable-application-lifecycle.md) defines **what** must occur. MDEX describes a dynamic runtime handler table; NestJS documentation describes generated framework providers. Feature requirements are portable, Feature implementations are stack-specific.

## 11. Revised decision and follow-up

- **Decided for documentation:** Feature-owned `initialize(entity)` registers only needed handlers through `entity.addHandler`; Engine dispatches cached lists at lifecycle points.
- **Retained:** mandatory Engine validation/authorization and Application transaction coordinator; deterministic execution and rollback semantics.
- **Not yet implemented:** MDEX `addHandler` runtime API, EntityClass lifecycle dispatch, query interception, application transaction callbacks.
- **Next:** review portable contract and runtime realization together; then implement and verify using HR-Prototype X on JSON and PostgreSQL.
