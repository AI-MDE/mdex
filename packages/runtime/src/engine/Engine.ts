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
import { FeatureRegistry, featureRegistry as defaultFeatures } from "../features/FeatureRegistry.ts";
import { assertAuthorized } from "./authorization.ts";
import { invalid, notFound } from "./errors.ts";
import type { Store, StoredRecord } from "../store/Store.ts";
import { logLine } from "../services/logging.js";
import { Logger } from "../services/Logger.ts";
import { RuleBook } from "./RuleBook.ts";
import { Context } from "../entity/Context.ts";
import { Transaction } from "../entity/Transaction.ts";
import { TransactionOperation } from "../entity/TransactionOperation.ts";
import type { Principal, OperationAction } from "../entity/types.ts";
import { EntityClass } from "../entity/EntityClass.ts";
import { FunctionModuleEntityClass } from "../entity/FunctionModuleEntityClass.ts";
import type { EntityHost } from "../entity/EntityHost.ts";
import type { UserProvisioner } from "@ai-mde/auth";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import { type Caller, SYSTEM, principalOf } from "./Caller.ts";


type Rec = StoredRecord;
type UseCase = { name: string; steps?: { title?: string; invoke?: { entity: string; operation: string; arguments?: Record<string, unknown> } }[]; inputs?: Record<string, { entity?: string }>; outcome?: string };

// How far a label may follow references (an Assignment shows its Employee, which shows its name).
const MAX_LABEL_DEPTH = 3;
const blank = (value: unknown) => value == null || value === "";
const keyOf = (e: EntityDefinition) => e.key || "id";

export class Engine implements EntityHost {
  readonly entities: EntityMap;
  readonly useCases: Map<string, UseCase>;
  readonly store: Store;
  readonly features: FeatureRegistry;
  /** Keeps the users in step with the records that are people (the user-account Feature); none: no users are kept. */
  readonly users?: UserProvisioner;
  readonly log = new Logger("engine");
  readonly #rules: RuleBook;
  readonly #classes = new Map<string, EntityClass>();
  readonly #open = new AsyncLocalStorage<Transaction>();

  constructor({ entities, useCases = new Map(), store, features = defaultFeatures, users }: {
    entities: EntityMap; useCases?: Map<string, UseCase>; store: Store; features?: FeatureRegistry; users?: UserProvisioner;
  }) {
    this.entities = entities;
    this.useCases = useCases;
    this.store = store;
    this.features = features;
    this.users = users;
    this.#rules = new RuleBook({ entities, readAll: (n) => this.readAll(n), callRule: (n, m, r, c) => this.callRule(n, m, r, c) });
    this.#loadEntityClasses();
  }

  // ---- the entity loader ----

  /** One Entity Class per entity (the application's for it, else the base), given its Features' handlers. */
  #loadEntityClasses() {
    const supplied = (this.entities as EntityMap & { entityClasses?: Map<string, unknown> }).entityClasses ?? new Map();
    for (const definition of this.entities.values()) {
      const given = supplied.get(definition.name);
      const entityClass = EntityClass.isEntityClass(given) ? new given(this, definition)
        : given && typeof given === "object" ? new FunctionModuleEntityClass(this, definition, given as Record<string, unknown>)
        : new EntityClass(this, definition);
      this.features.install(entityClass);
      this.#classes.set(definition.name, entityClass);
    }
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
  runAs(caller: unknown, entity: string, operation: string, args: Rec) { return this.run(entity, operation, args, caller as Caller); }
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
    const mode = audit?.enabled !== false ? audit?.history : undefined;
    if (!mode || mode === "none") return;
    await this.store.appendHistory(e.name, id, { action, at: new Date().toISOString(), actor: ctx.principal.id, record });
  }

  // ---- the frame ----

  #authorize(e: EntityDefinition, operation: string, caller: Caller, record?: Rec) {
    if (!caller.bypass) assertAuthorized(e, operation, principalOf(caller).roles, record);
  }

  #context(tx: Transaction, entity: string, operation: string, input?: Rec, current?: Rec) {
    return new Context({ principal: tx.principal, tx, log: this.log.for(`entity:${entity}`, tx.principal), entity, operation, input, current });
  }

  /** A context for a read outside any transaction. */
  #readContext(caller: Caller, entity: string, operation: string) {
    const tx = this.#open.getStore() ?? new Transaction(this, principalOf(caller), caller, `${entity}.${operation}`);
    return this.#context(tx, entity, operation);
  }

  /**
   * Runs `work` in one transaction, as the caller: all of it is stored, or none of it. A transaction
   * inside another joins it, as a savepoint, and the hooks run once, for the outermost:
   * beforeCommit (in it, may refuse) → commit → afterCommit → afterTransaction(committed), or
   * rollback → afterRollback → afterTransaction(rolledBack). After-hooks never change the outcome.
   */
  async transaction<T>(caller: Caller, work: (tx: Transaction) => Promise<T>, operation = ""): Promise<T> {
    const open = this.#open.getStore();
    if (open) {
      const mark = open.operations.length;
      try { return await this.store.transaction(() => work(open)); }
      catch (error) { open.operations.length = mark; throw error; }   // its savepoint undid them
    }
    const tx = new Transaction(this, principalOf(caller), caller, operation);
    let result: T;
    try {
      result = await this.#open.run(tx, () => this.store.transaction(async () => {
        const value = await work(tx);
        await this.#transactionHook(tx, LifecyclePoint.BeforeCommit);
        return value;
      }));
    } catch (error) {
      await this.#afterHook(tx, LifecyclePoint.AfterRollback, error);
      await this.#afterHook(tx, LifecyclePoint.AfterTransaction, "rolledBack");
      throw error;
    }
    await this.#afterHook(tx, LifecyclePoint.AfterCommit);
    await this.#afterHook(tx, LifecyclePoint.AfterTransaction, "committed");
    return result;
  }

  /**
   * A commit-time hook, on each changed entity's Entity Class, in the order its entity first changed.
   * Each gets the transaction's data as one JSON object (every operation, with its records; a copy of
   * its own), then its context, then what the point adds (the error, the outcome).
   */
  async #transactionHook(tx: Transaction, point: LifecyclePoint, ...args: unknown[]) {
    for (const entity of tx.changedEntities()) {
      await this.entityClass(entity).transactionHook(point, tx.data(), this.#context(tx, entity, tx.operation), args[0]);
    }
  }

  /** After the transaction: a failure is logged, and the transaction stays as it ended. */
  async #afterHook(tx: Transaction, point: LifecyclePoint, ...args: unknown[]) {
    for (const entity of tx.changedEntities()) {
      try { await this.entityClass(entity).transactionHook(point, tx.data(), this.#context(tx, entity, tx.operation), args[0]); }
      catch (error) { this.log.error(`${entity}.${point} failed after the transaction ${tx.id}: ${(error as Error).message}`); }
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
      this.#authorize(e, "update", caller, { ...current, ...patch });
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
        case "list": this.#authorize(e, operationName, caller); return entityClass.list(undefined, ctx());
        case "get": {
          const record = await entityClass.find(String(args.id ?? ""), ctx());
          this.#authorize(e, operationName, caller, record);
          if (!record) throw notFound(`${name} ${blank(args.id) ? "(no id)" : args.id} not found`);
          return record;
        }
        case "update": { const current = await this.#existing(e, args.id); this.#authorize(e, operationName, caller, { ...current, ...data }); return entityClass.update(current, data, ctx(current)); }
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

  /** Each reference on the record, by its target's business label ("Unknown" when it is gone). */
  async labels(name: string, record: Rec) {
    const e = this.#entity(name), out: Record<string, string> = {};
    for (const [attr, spec] of Object.entries(e.attributes || {})) {
      if (spec.type !== "reference" || blank(record[attr])) continue;
      const target = await this.store.get(spec.entity, String(record[attr]));
      out[attr] = target ? await this.businessLabel(spec.entity, target) : "Unknown";
    }
    return out;
  }
}

/** The engine for an application's model and store. */
export function createEngine(options: ConstructorParameters<typeof Engine>[0]) {
  return new Engine(options);
}
