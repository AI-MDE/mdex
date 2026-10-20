// The runtime's operation engine: every read and change to an application's records goes through
// here. The engine keeps the frame around each entity's work, so no Entity Class can skip it:
// authorization, the transaction (and its hooks), turning a refusal into its designed status,
// history, and the log. The work itself is the entity's Entity Class (../entity/EntityClass.ts):
// the application's class for the entity, else the base, which carries it out from the design.
//
// When the engine is made, it is the entity loader: it makes one Entity Class per entity and gives
// each the handlers of the Features its design enables (each Feature's `initHooks`).
//
// Refusals are RuntimeErrors carrying their HTTP status (errors.ts). Anything else thrown is a
// fault: a defect, or a model the engine cannot run (a use case naming an input it does not declare).
import { AsyncLocalStorage } from "node:async_hooks";
import type { EntityDefinition, EntityMap } from "../meta/model-types.ts";
import { FeatureRegistry } from "../features/FeatureRegistry.ts";
import { invalid, notFound, forbidden } from "./errors.ts";
import type { Authorizer } from "./Authorizer.ts";
import { GrantAuthorizer } from "./GrantAuthorizer.ts";
import type { TransactionObserver } from "./TransactionObserver.ts";
import type { BusinessEventSink } from "./BusinessEventSink.ts";
import type { Store, StoredRecord } from "../store/Store.ts";
import { logLine, currentCorrelationId } from "../services/logging.js";
import { Logger } from "../services/Logger.ts";
import { RuleBook } from "./RuleBook.ts";
import { Context } from "../entity/Context.ts";
import { Transaction } from "../entity/Transaction.ts";
import { TransactionOperation } from "../entity/TransactionOperation.ts";
import type { Principal, OperationAction } from "../entity/types.ts";
import { EntityClass } from "../entity/EntityClass.ts";
import { FunctionModuleEntityClass } from "../entity/FunctionModuleEntityClass.ts";
import { ContributedClasses } from "../work/ContributedClasses.ts";
import type { EntityHost } from "../entity/EntityHost.ts";
import type { UserProvisioner } from "@ai-mde/auth";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import { type Caller, SYSTEM, principalOf } from "./Caller.ts";


type Rec = StoredRecord;
type UseCase = { name: string; steps?: { title?: string; invoke?: { entity: string; operation: string; arguments?: Record<string, unknown> } }[]; inputs?: Record<string, { entity?: string }>; outcome?: string };

// How far a label may follow references (an Assignment shows its Employee, which shows its name).
const MAX_LABEL_DEPTH = 3;
// How many times a transaction that met a concurrent change is run before the conflict is refused.
const MAX_ATTEMPTS = 3;
const blank = (value: unknown) => value == null || value === "";
const keyOf = (e: EntityDefinition) => e.key || "id";
const sameRoles = (left: string[], right: string[]) => {
  if (left.length !== right.length) return false;
  const expected = [...right].sort();
  return [...left].sort().every((role, index) => role === expected[index]);
};

export class Engine implements EntityHost {
  readonly entities: EntityMap;
  readonly useCases: Map<string, UseCase>;
  readonly store: Store;
  readonly features: FeatureRegistry;
  /** Keeps the users in step with the records that are people (the user-account Feature); none: no users are kept. */
  readonly users?: UserProvisioner;
  /** May the caller do this, and which records may it read; the grants and own-records-only by default. */
  readonly authorizer: Authorizer;
  /** The application-wide transaction hooks (the Application), run before each Entity Class's. */
  readonly observer?: TransactionObserver;
  /** Records each transaction's business events as it commits; none: the design declares none. */
  readonly events?: BusinessEventSink;
  readonly log: Logger;
  readonly #rules: RuleBook;
  readonly #classes = new Map<string, EntityClass>();
  readonly #open = new AsyncLocalStorage<Transaction>();

  /** Whether a principal may link a record to a user who already exists (the user-account Feature). */
  readonly linksUsers: (principal: Principal) => boolean;

  constructor({ entities, useCases = new Map(), store, features = new FeatureRegistry(), users, authorizer, observer, events, linksUsers, log = new Logger("engine") }: {
    entities: EntityMap; useCases?: Map<string, UseCase>; store: Store; features?: FeatureRegistry; users?: UserProvisioner;
    authorizer?: Authorizer; observer?: TransactionObserver; events?: BusinessEventSink; log?: Logger;
    /** Who may link a record that is a person to a user who already exists (and so give that user the record's roles): the system, and the user administrator. */
    linksUsers?: (principal: Principal) => boolean;
  }) {
    this.entities = entities;
    this.log = log;
    this.useCases = useCases;
    this.store = store;
    this.features = features;
    this.users = users;
    this.authorizer = authorizer ?? new GrantAuthorizer(entities);
    this.observer = observer;
    this.events = events;
    this.linksUsers = linksUsers ?? ((principal) => principal.id === SYSTEM.principal!.id);
    this.#rules = new RuleBook({ entities, readAll: (n) => this.readAll(n), find: (n, w) => this.readWhere(n, w), callRule: (n, m, r, c) => this.callRule(n, m, r, c) });
    this.#loadEntityClasses();
  }

  // ---- the entity loader ----

  /** One Entity Class per entity (the application's for it, else the base), given its Features' handlers. */
  #loadEntityClasses() {
    const supplied = (this.entities as EntityMap & { entityClasses?: Map<string, unknown> }).entityClasses ?? new Map();
    for (const definition of this.entities.values()) {
      const given = supplied.get(definition.name);
      // A concept a Feature contributes (a work item) is the runtime's class for it, or the application's extending it.
      const provided = ContributedClasses.classFor(definition);
      const entityClass = EntityClass.isEntityClass(given) ? new given(this, definition)
        : given && typeof given === "object" ? new FunctionModuleEntityClass(this, definition, given as Record<string, unknown>)
        : provided ? new provided(this, definition)
        : new EntityClass(this, definition);
      this.features.install(entityClass);
      this.#classes.set(definition.name, entityClass);
    }
    ContributedClasses.install(this);
  }

  entityClass(name: string): EntityClass {
    const entityClass = this.#classes.get(name);
    if (!entityClass) throw notFound(`Unknown entity: ${name}`);
    return entityClass;
  }

  #entity(name: string): EntityDefinition {
    const e = this.entities.get(name);
    if (!e) throw notFound(`Unknown entity: ${name}`);
    return e;
  }

  // ---- what an Entity Class and the rules use ----

  async readAll(entity: string): Promise<Rec[]> { return this.store.all(entity); }
  async readOne(entity: string, id: string): Promise<Rec | undefined> { return this.store.get(entity, id); }
  /** The records whose attributes have these values: the store narrows the read (no full scan on PostgreSQL). */
  async readWhere(entity: string, where: Rec): Promise<Rec[]> { return Object.keys(where).length ? this.store.find(entity, where) : this.store.all(entity); }
  runAs(caller: unknown, entity: string, operation: string, args: Rec) { return this.run(entity, operation, args, caller as Caller); }
  allowsAs(caller: unknown, entity: string, operation: string, record?: Rec): boolean {
    const c = caller as Caller;
    return !!c.bypass || this.authorizer.authorize(principalOf(c), this.#entity(entity), operation, record).allowed;
  }
  historyAs(caller: unknown, entity: string, id: string) { return this.history(entity, id, caller as Caller); }
  checkRules(e: EntityDefinition, record: Rec, ids: string[] | undefined, ctx: Context) { return this.#rules.check(e, record, ids, ctx); }
  checkConstraints(e: EntityDefinition, record: Rec, ctx: Context) { return this.#rules.checkConstraints(e, record, ctx); }

  /** A `code` rule's method, by the name the design gives, on the Entity Class of the entity the rule is on. */
  async callRule(entity: string, method: string, record: Rec, ctx: Context) {
    const entityClass = this.entityClass(entity);
    const fn = (entityClass as unknown as Record<string, unknown>)[method];
    if (typeof fn !== "function") throw new Error(`Unknown Entity Class method: ${entity}.${method}`);
    return fn.call(entityClass, record, ctx);
  }

  async write(e: EntityDefinition, record: Rec, ctx: Context, action = "update") {
    const id = String(record[keyOf(e)]);
    logLine("engine", `${action} ${e.name} ${id} by ${ctx.principal.id}${ctx.principal.roles.length ? ` (${ctx.principal.roles.join(",")})` : ""}`, "debug");
    await this.store.put(e.name, id, record, ctx.expected ? { expect: ctx.expected } : undefined);
    await this.#recordHistory(e, id, action, record, ctx);
    ctx.tx.operations.push(new TransactionOperation({ entity: e.name, operation: ctx.operation, action: action as OperationAction, id, record, current: ctx.current, input: ctx.input }));
  }

  async removeRecord(e: EntityDefinition, current: Rec, ctx: Context) {
    const id = String(current[keyOf(e)]);
    await this.#recordHistory(e, id, "delete", current, ctx);
    logLine("engine", `remove ${e.name} ${id} by ${ctx.principal.id}${ctx.principal.roles.length ? ` (${ctx.principal.roles.join(",")})` : ""}`, "debug");
    await this.store.remove(e.name, id);
    ctx.tx.operations.push(new TransactionOperation({ entity: e.name, operation: ctx.operation, action: "delete", id, record: current, current, input: ctx.input }));
  }

  async #recordHistory(e: EntityDefinition, id: string, action: string, record: Rec, ctx: Context) {
    const audit = e.features?.["audit-trail"] as { enabled?: boolean; history?: string } | undefined;
    // A concept a Feature contributes keeps its history whatever the audit settings (work items).
    const mode = e.provider ? "full" : audit?.enabled !== false ? audit?.history : undefined;
    if (!mode || mode === "none") return;
    await this.store.appendHistory(e.name, id, { action, at: new Date().toISOString(), actor: ctx.principal.id, record });
  }

  // ---- the frame ----

  #authorize(e: EntityDefinition, operation: string, caller: Caller, record?: Rec) {
    if (caller.bypass) return;
    const decision = this.authorizer.authorize(principalOf(caller), e, operation, record);
    if (!decision.allowed) {
      this.log.warn(`refused ${e.name}.${operation} for ${principalOf(caller).id}: ${decision.reason}`);
      throw forbidden(decision.reason);
    }
  }

  /**
   * A change is allowed on the record as it is stored, and on the record as it will be: a grant that
   * holds only while a record is in some state (a Draft), or only for one's own records, cannot be
   * met by the patch itself (sending `status: "Draft"`, or making oneself the owner).
   */
  #authorizeChange(e: EntityDefinition, operation: string, caller: Caller, current: Rec, patch: Rec) {
    this.#authorize(e, operation, caller, current);
    this.#authorize(e, operation, caller, { ...current, ...patch });
  }

  /**
   * The caller's read restriction, on a read whose records go back to it (a list, a record by id).
   * The reads rules and hooks make are not restricted: a business rule judges every record, whoever
   * is asking (a capacity rule counts every assignment).
   */
  #restricted(ctx: Context, caller: Caller, e: EntityDefinition): Context {
    if (!caller.bypass) ctx.restriction = this.authorizer.restrict(principalOf(caller), e) ?? undefined;
    return ctx;
  }

  #context(tx: Transaction, entity: string, operation: string, input?: Rec, current?: Rec) {
    return new Context({ principal: tx.principal, tx, log: this.log.for(`entity:${entity}`, tx.principal), entity, operation, input, current });
  }

  /** A context for a read outside any transaction, restricted to what the caller may read. */
  #readContext(caller: Caller, entity: string, operation: string) {
    const tx = this.#open.getStore() ?? new Transaction(this, principalOf(caller), caller, `${entity}.${operation}`);
    return this.#restricted(this.#context(tx, entity, operation), caller, this.#entity(entity));
  }

  /** A context for the application's own work in a transaction (`app.transaction`): the principal, the transaction, the log. */
  context(tx: Transaction, operation = tx.operation): Context { return this.#context(tx, "", operation); }

  /**
   * Runs `work` in one transaction, as the caller: all of it is stored, or none of it. A transaction
   * inside another joins it, as a savepoint, and the hooks run once, for the outermost:
   * beforeCommit (in it, may refuse) → commit → afterCommit → afterTransaction(committed), or
   * rollback → afterRollback → afterTransaction(rolledBack). After-hooks never change the outcome.
   */
  async transaction<T>(caller: Caller, work: (tx: Transaction) => Promise<T>, operation = ""): Promise<T> {
    const open = this.#open.getStore();
    if (open) {
      // A nested operation may join a transaction only as its original principal.
      // A caller cannot silently borrow another caller’s transaction privileges.
      if (principalOf(caller).id !== open.principal.id ||
          !sameRoles(principalOf(caller).roles, open.principal.roles) ||
          !!caller.bypass !== open.bypass) {
        throw forbidden("A nested transaction cannot change its caller or privileges");
      }
      const [mark, raisedMark] = [open.operations.length, open.raised.length];
      try { return await this.store.transaction(() => work(open)); }
      catch (error) { open.operations.length = mark; open.raised.length = raisedMark; throw error; }   // its savepoint undid them
    }
    // A transaction that lost a race with another (the store says so: `retryable`) is run again from
    // the start, a few times, before its conflict is the caller's: nothing of it was stored.
    for (let attempt = 1; ; attempt++) {
      const tx = new Transaction(this, principalOf(caller), caller, operation);
      // Before anything has changed: the application may refuse, and nothing is to undo.
      await this.observer?.beforeTransaction?.(this.context(tx));
      let result: T;
      try {
        result = await this.#open.run(tx, () => this.store.transaction(async () => {
          const value = await work(tx);
          await this.#transactionHook(tx, LifecyclePoint.BeforeCommit);
          // Each attempt is a new Transaction, so what an attempt that is run again recorded was undone with it.
          await this.events?.record(tx.data(), tx.raised, { correlationId: currentCorrelationId() });
          return value;
        }));
      } catch (error) {
        await this.#afterHook(tx, LifecyclePoint.AfterRollback, error);
        await this.#afterHook(tx, LifecyclePoint.AfterTransaction, "rolledBack");
        if ((error as { retryable?: boolean })?.retryable && attempt < MAX_ATTEMPTS) {
          this.log.warn(`transaction ${tx.id} (${operation}) met a concurrent change; running it again (attempt ${attempt + 1})`);
          continue;
        }
        throw error;
      }
      this.events?.afterCommit();
      await this.#afterHook(tx, LifecyclePoint.AfterCommit);
      await this.#afterHook(tx, LifecyclePoint.AfterTransaction, "committed");
      return result;
    }
  }

  /**
   * A commit-time hook, on each changed entity's Entity Class, in the order its entity first changed.
   * Each gets the transaction's data as one JSON object (every operation, with its records; a copy of
   * its own), then its context, then what the point adds (the error, the outcome).
   */
  async #transactionHook(tx: Transaction, point: LifecyclePoint, ...args: unknown[]) {
    await this.#observe(tx, point, args[0]);
    for (const entity of tx.changedEntities()) {
      await this.entityClass(entity).transactionHook(point, tx.data(), this.#context(tx, entity, tx.operation), args[0]);
    }
  }

  /** After the transaction: a failure is logged, and the transaction stays as it ended. */
  async #afterHook(tx: Transaction, point: LifecyclePoint, ...args: unknown[]) {
    try { await this.#observe(tx, point, args[0]); }
    catch (error) { this.log.error(`the application's ${point} failed after the transaction ${tx.id}: ${(error as Error).message}`); }
    for (const entity of tx.changedEntities()) {
      try { await this.entityClass(entity).transactionHook(point, tx.data(), this.#context(tx, entity, tx.operation), args[0]); }
      catch (error) { this.log.error(`${entity}.${point} failed after the transaction ${tx.id}: ${(error as Error).message}`); }
    }
  }

  /** The application's hook at a commit-time point, first, for every transaction. */
  async #observe(tx: Transaction, point: LifecyclePoint, extra: unknown) {
    const observer = this.observer;
    if (!observer) return;
    const ctx = this.context(tx);
    switch (point) {
      case LifecyclePoint.BeforeCommit: await observer.beforeCommit?.(tx.data(), ctx); break;
      case LifecyclePoint.AfterCommit: await observer.afterCommit?.(tx.data(), ctx); break;
      case LifecyclePoint.AfterRollback: await observer.afterRollback?.(tx.data(), ctx, extra); break;
      case LifecyclePoint.AfterTransaction: await observer.afterTransaction?.(tx.data(), ctx, extra as "committed" | "rolledBack"); break;
    }
  }

  async #existing(e: EntityDefinition, id: unknown) {
    const record = blank(id) ? undefined : await this.store.get(e.name, String(id));
    if (!record) throw notFound(`${e.name} ${blank(id) ? "(no id)" : id} not found`);
    return record;
  }

  // ---- the operations a request can run ----

  async list(name: string, filters: Rec | undefined, caller: Caller) {
    const e = this.#entity(name);
    this.#authorize(e, "list", caller);
    return this.entityClass(name).list(filters, this.#readContext(caller, name, "list"));
  }

  async get(name: string, id: string, caller: Caller) {
    const e = this.#entity(name);
    const record = await this.entityClass(name).find(id, this.#readContext(caller, name, "get"));
    this.#authorize(e, "get", caller, record);
    if (!record) throw notFound(`${name} ${id} not found`);
    return record;
  }

  async create(name: string, data: Rec, caller: Caller = SYSTEM) {
    const e = this.#entity(name);
    this.#authorize(e, "create", caller, data);
    return this.transaction(caller, (tx) => this.entityClass(name).create(data, this.#context(tx, name, "create", data)), `${name}.create`);
  }

  async update(name: string, id: string, patch: Rec, caller: Caller = SYSTEM) {
    const e = this.#entity(name);
    return this.transaction(caller, async (tx) => {
      const current = await this.#existing(e, id);
      this.#authorizeChange(e, "update", caller, current, patch);
      return this.entityClass(name).update(current, patch, this.#context(tx, name, "update", patch, current));
    }, `${name}.update`);
  }

  async remove(name: string, id: string, caller: Caller = SYSTEM) {
    const e = this.#entity(name);
    return this.transaction(caller, async (tx) => {
      const current = await this.#existing(e, id);
      this.#authorize(e, "delete", caller, current);
      return this.entityClass(name).delete(current, this.#context(tx, name, "delete", {}, current));
    }, `${name}.delete`);
  }

  /** Runs an entity operation by name: create, get, list, update, delete, a transition, a custom
   *  operation, or an Entity Class method. `args`: `{ id, data, ...values }`. */
  async run(name: string, operationName: string, args: Rec = {}, caller: Caller = SYSTEM): Promise<unknown> {
    const e = this.#entity(name);
    const operation = e.operations?.[operationName];
    if (!operation) throw invalid(`Unknown operation: ${name}.${operationName}`);
    const data = (args.data as Rec) ?? args;
    const entityClass = this.entityClass(name);
    logLine("engine", `run ${name}.${operationName}${args.id ? ` id=${args.id}` : ""}`, "debug");
    return this.transaction(caller, async (tx) => {
      const ctx = (current?: Rec, operationLabel = operationName, input: Rec = data) => this.#context(tx, name, operationLabel, input, current);
      switch (operation.action) {
        case "create": this.#authorize(e, operationName, caller, data); return entityClass.create(data, ctx());
        case "list": {
          this.#authorize(e, operationName, caller);
          // Its filters: the arguments naming one of the entity's attributes, as on GET /api/<Entity>.
          const filters = Object.fromEntries(Object.entries(data).filter(([attribute]) => Object.hasOwn(e.attributes ?? {}, attribute)));
          return entityClass.list(Object.keys(filters).length ? filters : undefined, this.#restricted(ctx(), caller, e));
        }
        case "get": {
          const record = await entityClass.find(String(args.id ?? ""), this.#restricted(ctx(), caller, e));
          this.#authorize(e, operationName, caller, record);
          if (!record) throw notFound(`${name} ${blank(args.id) ? "(no id)" : args.id} not found`);
          return record;
        }
        case "update": { const current = await this.#existing(e, args.id); this.#authorizeChange(e, operationName, caller, current, data); return entityClass.update(current, data, ctx(current)); }
        case "delete": { const current = await this.#existing(e, args.id); this.#authorize(e, operationName, caller, current); return entityClass.delete(current, ctx(current, operationName, {})); }
        // A transition's refusals are designed under its own name.
        case "transition": { const current = await this.#existing(e, args.id); this.#authorize(e, operationName, caller, current); return entityClass.transition(operation.transition, current, ctx(current, operation.transition, {})); }
        case "custom": { const current = await this.#existing(e, args.id); this.#authorize(e, operationName, caller, current); return entityClass.custom(operationName, current, data, ctx(current)); }
        // A custom operation: the Entity Class's method of its name, `(record, ctx)`, on the record the
        // body's id names, or none (an operation that makes records rather than changing one). It
        // changes records through ctx.tx.run, so each change is authorized and checked as its own.
        case "method": {
          const current = blank(args.id) ? undefined : await this.#existing(e, args.id);
          this.#authorize(e, operationName, caller, current);
          const input = { ...data, ...(current ? await this.#rules.resolveNeeds(e, operation.needs, current) : {}) };
          const context = ctx(current, operationName, input);
          // The rules its design enforces (preconditions, code rules), on the record as it is, first.
          if (current && operation.rules?.length) await this.checkRules(e, current, operation.rules, context);
          return this.callRule(name, operation.method, current, context);
        }
        default: throw new Error(`Unsupported operation action: ${operation.action}`);
      }
    }, `${name}.${operationName}`);
  }

  /** Runs a use case's steps in order, as one transaction: a failing step undoes the ones before it. */
  async runUseCase(name: string, input: Rec = {}, caller: Caller = SYSTEM) {
    const useCase = this.useCases.get(name);
    if (!useCase) throw notFound(`Unknown use case: ${name}`);
    if (!useCase.steps) throw invalid(`"${name}" is a walkthrough: run its entity operations one by one`);
    return this.transaction(caller, async () => {
      const results: { step: number; title: string; result: unknown }[] = [];
      let result: unknown;
      for (const [index, step] of useCase.steps!.entries()) {
        if (!step.invoke) throw new Error(`Use case ${name}, step ${index + 1}: no "invoke"`);
        const { entity: target, operation, arguments: declared = {} } = step.invoke;
        const inputName = target.startsWith("$") ? target.slice(1) : null;
        const entityName = inputName ? useCase.inputs?.[inputName]?.entity : target;
        if (!entityName) throw new Error(`Use case ${name}, step ${index + 1}: input "${inputName}" is not declared`);
        const data = Object.fromEntries(Object.entries(declared).map(([k, v]) => [k, typeof v === "string" && v.startsWith("$") ? input[v.slice(1)] : v]));
        const id = inputName ? input[inputName] : input.id;
        result = await this.run(entityName, operation, { id, data }, caller);
        results.push({ step: index + 1, title: step.title || operation, result });
      }
      return { useCase: name, outcome: useCase.outcome, result, results };
    }, name);
  }

  async history(name: string, id: string, caller: Caller) {
    const e = this.#entity(name);
    this.#authorize(e, "get", caller, await this.store.get(name, id));
    return this.store.history(name, id);
  }

  // ---- labels ----

  /** A record's business label: its display attribute(s), following a referenced display through
   *  its target (bounded, so a display cycle ends in a label rather than a loop). */
  async businessLabel(name: string, record: Rec | undefined, depth = 0): Promise<string> {
    if (!record) return "";
    const e = this.#entity(name);
    const fields = ([] as string[]).concat((e.display as string | string[]) || "name");
    if (fields.length > 1) return fields.map((f) => record[f]).filter((v) => !blank(v)).join(" ");
    const field = fields[0], spec = e.attributes?.[field], value = record[field];
    if (spec?.type === "reference" && !blank(value)) {
      if (depth >= MAX_LABEL_DEPTH) return String(value);
      const target = await this.store.get(spec.entity, String(value));
      return target ? this.businessLabel(spec.entity, target, depth + 1) : "Unknown";
    }
    if (!blank(value)) return String(value);
    if (!blank(record.name)) return String(record.name);
    // No naming attribute: the first two plain values, "Sale · 2026-01-15".
    return Object.entries(e.attributes || {})
      .filter(([attr, s]) => !s.generated && attr !== keyOf(e) && ["string", "enum", "date", "datetime", "number"].includes(s.type) && !blank(record[attr]))
      .slice(0, 2).map(([attr]) => String(record[attr])).join(" · ");
  }

  /**
   * Each reference on the record, by its target's business label ("Unknown" when it is gone). With a
   * caller, only the references whose target it may read (a record by id, and within its read
   * restriction): a label is part of the target, so a caller who may not read it does not get it.
   * `seen` keeps the labels already found for one answer, so a list reads each target once.
   */
  async labels(name: string, record: Rec, caller?: Caller, seen = new Map<string, string | null>()) {
    const e = this.#entity(name), out: Record<string, string> = {};
    for (const [attr, spec] of Object.entries(e.attributes || {})) {
      if (spec.type !== "reference" || blank(record[attr])) continue;
      const key = `${spec.entity}\u0000${record[attr]}`;
      if (!seen.has(key)) seen.set(key, await this.#labelFor(spec.entity, String(record[attr]), caller));
      const label = seen.get(key);
      if (label != null) out[attr] = label;
    }
    return out;
  }

  async #labelFor(entity: string, id: string, caller?: Caller): Promise<string | null> {
    const target = await this.store.get(entity, id);
    if (!target) return "Unknown";
    if (caller && !caller.bypass) {
      const principal = principalOf(caller), e = this.#entity(entity);
      if (!this.authorizer.authorize(principal, e, "get", target).allowed) return null;
      const restriction = this.authorizer.restrict(principal, e);
      if (restriction && !restriction(target)) return null;
    }
    return this.businessLabel(entity, target);
  }
}

/** The engine for an application's model and store. */
export function createEngine(options: ConstructorParameters<typeof Engine>[0]) {
  return new Engine(options);
}
