// The base Entity Class: it does an entity's work, from the design alone, in the lifecycle's order
// (docs/portable-application-lifecycle.md); an application's class for the entity overrides only
// what differs (docs/runtime-application-architecture.md, §7 "The engine and the Entity Classes").
//
//   create      prepare → beforeCreate → validate → rules → write → afterCreate
//   update      merge → beforeUpdate → validate (the whole record) → rules → conditional write → afterUpdate
//   transition  from-state → beforeTransition → validate → rules → write → afterTransition
//   delete      beforeDelete → kept (soft delete) or referenced-by check → write or remove → afterDelete
//   get, list   beforeQuery → the store → afterQuery
//
// At each point the operation calls the hook method (`this.beforeCreate(record, ctx)`); the base hook
// runs the handlers the entity was given at load (each enabled Feature's `initHooks`), and a class
// that overrides it calls `super.beforeCreate(record, ctx)`. Forgetting `super` is an error, not a
// silent skip of the Features. A hook may set values
// before the checks; it never skips them. The engine keeps the frame around all of it: the
// transaction, authorization, turning a refusal into its designed status, the request log.
//
// An Entity Class is stateless: its only fields are what it is given when it is made (`engine`,
// `entity`) and its handler lists, all set at load. Everything about a call comes in `ctx`.
import { randomUUID } from "node:crypto";
import type { EntityDefinition, ModelField } from "../meta/model-types.ts";
import { invalid, notFound, conflict, RuntimeError } from "../engine/errors.ts";
import type { Context } from "./Context.ts";
import type { Rec, Handler, TransactionData } from "./types.ts";
import type { EntityHost } from "./EntityHost.ts";
import { Query } from "./Query.ts";
import { LifecyclePoint } from "./LifecyclePoint.ts";
import { LifecycleHandlers } from "./LifecycleHandlers.ts";

const blank = (value: unknown) => value == null || value === "";


export class EntityClass {
  /** Whether a value is an Entity Class (a class with the base's operations), rather than a module of functions. */
  static isEntityClass(value: unknown): value is typeof EntityClass {
    return typeof value === "function" && typeof (value as { prototype?: { create?: unknown } }).prototype?.create === "function";
  }

  readonly engine: EntityHost;
  readonly entity: EntityDefinition;
  /** Its Features' handlers, by lifecycle point: given at load, run by the base hook methods. */
  readonly handlers: LifecycleHandlers;

  constructor(engine: EntityHost, entity: EntityDefinition) {
    this.engine = engine;
    this.entity = entity;
    this.handlers = new LifecycleHandlers(entity.name);
  }

  get name(): string { return this.entity.name; }
  get key(): string { return this.entity.key || "id"; }

  // ---- handlers, given at load ----

  /** Adds a handler at a lifecycle point: a Feature's `initHooks` calls it, once, when the model loads. */
  addHandler(point: LifecyclePoint, handler: Handler) {
    this.handlers.add(point, handler);
  }

  /** After a hook method: the override called `super`, so its handlers ran. */
  #handled(point: LifecyclePoint, ctx: Context) {
    this.handlers.assertFired(point, ctx, this.constructor.name);
  }

  /** A transaction hook, as the engine calls it at commit time: the hook, then its handlers' check. */
  async transactionHook(point: LifecyclePoint, data: TransactionData, ctx: Context, extra?: unknown) {
    switch (point) {
      case LifecyclePoint.BeforeCommit: await this.beforeCommit(data, ctx); break;
      case LifecyclePoint.AfterCommit: await this.afterCommit(data, ctx); break;
      case LifecyclePoint.AfterRollback: await this.afterRollback(data, ctx, extra); break;
      case LifecyclePoint.AfterTransaction: await this.afterTransaction(data, ctx, extra as "committed" | "rolledBack"); break;
      default: throw new Error(`${point} is not a transaction hook`);
    }
    this.#handled(point, ctx);
  }

  // ---- the operations, from the design ----

  async create(input: Rec, ctx: Context): Promise<Rec> {
    const record = this.prepare(input);
    await this.beforeCreate(record, ctx);
    this.#handled(LifecyclePoint.BeforeCreate, ctx);
    await this.validate(record, ctx);
    this.#handled(LifecyclePoint.Validate, ctx);
    if (await this.engine.readOne(this.name, String(record[this.key]))) throw conflict(`${this.name} ${record[this.key]} already exists`);
    await this.checkRules(record, ctx);
    await this.write(record, ctx, "create");
    await this.afterCreate(record, ctx);
    this.#handled(LifecyclePoint.AfterCreate, ctx);
    return record;
  }

  async update(current: Rec, patch: Rec, ctx: Context): Promise<Rec> {
    const record = this.merge(current, patch);
    await this.beforeUpdate(record, ctx);
    this.#handled(LifecyclePoint.BeforeUpdate, ctx);
    await this.validate(record, ctx);
    this.#handled(LifecyclePoint.Validate, ctx);
    await this.checkRules(record, ctx);
    await this.write(record, ctx, "update");
    await this.afterUpdate(record, ctx);
    this.#handled(LifecyclePoint.AfterUpdate, ctx);
    return record;
  }

  async transition(name: string, current: Rec, ctx: Context): Promise<Rec> {
    const transition = this.entity.transitions?.[name];
    if (!transition) throw new Error(`Unknown transition: ${this.name}.${name}`);
    const state = this.entity.stateAttribute as string;
    if (!transition.from.includes(current[state])) throw invalid(`${name} is not allowed from ${current[state]}`);
    const record: Rec = { ...current, [state]: transition.to };
    await this.beforeTransition(record, ctx);
    this.#handled(LifecyclePoint.BeforeTransition, ctx);
    await this.validate(record, ctx);
    this.#handled(LifecyclePoint.Validate, ctx);
    // A transition's rules are about the record as it is (may it move?); constraints, as it will be.
    await this.engine.checkRules(this.entity, current, transition.rules, ctx);
    await this.engine.checkConstraints(this.entity, record, ctx);
    await this.write(record, ctx, "transition");
    await this.afterTransition(record, ctx);
    this.#handled(LifecyclePoint.AfterTransition, ctx);
    return record;
  }

  async delete(current: Rec, ctx: Context): Promise<boolean> {
    await this.beforeDelete(current, ctx);
    this.#handled(LifecyclePoint.BeforeDelete, ctx);
    if (ctx.kept) {
      // Kept instead (soft delete): changed, not removed, so what refers to it still sees it.
      const record = { ...current, ...ctx.kept };
      await this.validate(record, ctx);
      this.#handled(LifecyclePoint.Validate, ctx);
      await this.write(record, ctx, "delete");
      await this.afterDelete(record, ctx);
      this.#handled(LifecyclePoint.AfterDelete, ctx);
      return true;
    }
    await this.assertUnreferenced(String(current[this.key]));
    await this.engine.removeRecord(this.entity, current, ctx);
    await this.afterDelete(current, ctx);
    this.#handled(LifecyclePoint.AfterDelete, ctx);
    return true;
  }

  /** An operation the design defines by what it sets and creates (`set`, `create`), with no code. */
  async custom(name: string, current: Rec, args: Rec, ctx: Context): Promise<Rec> {
    const operation = this.entity.operations[name];
    await this.engine.checkRules(this.entity, current, operation.rules, ctx);
    const fill = (value: unknown) => value === "$self" ? current[this.key] : typeof value === "string" && value.startsWith("$") ? args[value.slice(1)] : value;
    const patch = Object.fromEntries(Object.entries(operation.set ?? {}).map(([attr, value]) => [attr, fill(value)]));
    let result = Object.keys(patch).length ? await this.update(current, patch, ctx.derive({ operation: "update", input: patch, current })) : current;
    if (operation.create) {
      const data = Object.fromEntries(Object.entries(operation.create.data ?? {}).map(([attr, value]) => [attr, fill(value)]));
      result = await this.engine.entityClass(operation.create.entity).create(data, ctx.derive({ entity: operation.create.entity, operation: "create", input: data, current: undefined }));
    }
    return result;
  }

  /** A record by id, if the reads allow it (else undefined). */
  async find(id: string, ctx: Context): Promise<Rec | undefined> {
    const query = new Query("get");
    await this.beforeQuery(query, ctx);
    this.#handled(LifecyclePoint.BeforeQuery, ctx);
    const record = await this.engine.readOne(this.name, id);
    if (!record || !query.matches(record)) return undefined;
    const rows = [record];
    await this.afterQuery(rows, ctx);
    this.#handled(LifecyclePoint.AfterQuery, ctx);
    return rows[0];
  }

  async get(id: string, ctx: Context): Promise<Rec> {
    const record = await this.find(id, ctx);
    if (!record) throw notFound(`${this.name} ${id} not found`);
    return record;
  }

  async list(filters: Rec | undefined, ctx: Context): Promise<Rec[]> {
    const query = new Query("list", filters ?? {});
    await this.beforeQuery(query, ctx);
    this.#handled(LifecyclePoint.BeforeQuery, ctx);
    const rows = (await this.engine.readAll(this.name)).filter((r) => query.matches(r));
    await this.afterQuery(rows, ctx);
    this.#handled(LifecyclePoint.AfterQuery, ctx);
    return rows;
  }

  // ---- the steps, for an override to call ----

  /** A new record from the input: the design's attributes, their defaults, a generated key. */
  prepare(input: Rec): Rec {
    const record: Rec = {};
    for (const [name, spec] of Object.entries(this.entity.attributes || {})) {
      let value = input[name];
      if (value == null && spec.default != null) value = spec.default;
      if (spec.generated && spec.type === "uuid" && blank(value)) value = randomUUID();
      if (value != null) record[name] = value;
    }
    return record;
  }

  /** The stored record with the patch applied: only the design's attributes, never a read-only one or the key. */
  merge(current: Rec, patch: Rec): Rec {
    const record: Rec = { ...current };
    for (const [name, value] of Object.entries(patch)) {
      const spec = this.entity.attributes?.[name];
      if (!spec) throw invalid(`Unknown attribute: ${this.name}.${name}`);
      if (spec.readOnly) throw invalid(`${name} is read-only`);
      if (name === this.key && String(value) !== String(current[name])) throw invalid(`${name} is the key and cannot change`);
      record[name] = value;
    }
    return record;
  }

  /**
   * The record as it will be written: the key, every required value, and each reference that is new
   * or changed. Then the entity's `validate` handlers (Features: unique, …), which may only refuse.
   */
  async validate(record: Rec, ctx: Context) {
    if (blank(record[this.key])) throw invalid(`Missing key ${this.key}`);
    for (const [name, spec] of Object.entries(this.entity.attributes || {})) {
      if (spec.required && blank(record[name])) throw invalid(`${name} is required`);
      if (spec.type === "reference" && (!ctx.current || String(ctx.current[name] ?? "") !== String(record[name] ?? ""))) await this.assertReference(spec, record[name]);
    }
    await this.handlers.fire(LifecyclePoint.Validate, record, ctx);
  }

  /** The design's rules for this operation, and the entity's constraints. */
  async checkRules(record: Rec, ctx: Context) {
    await this.engine.checkRules(this.entity, record, this.entity.operations?.[ctx.operation]?.rules, ctx);
    await this.engine.checkConstraints(this.entity, record, ctx);
  }

  /** Stores the record (only if `ctx.expected` still holds), with its history; `action` names the change in it. */
  async write(record: Rec, ctx: Context, action: string) {
    await this.engine.write(this.entity, record, ctx, action);
  }

  async assertReference(spec: ModelField, value: unknown) {
    if (blank(value)) return;
    if (!(await this.engine.readOne(spec.entity, String(value)))) throw invalid(`Reference not found: ${spec.entity} ${value}`);
  }

  // A record still referenced by another is not deleted: the reference would point at nothing.
  // (A relationship's Cascade is recorded in the model, not applied here.)
  async assertUnreferenced(id: string) {
    for (const other of this.engine.entities.values()) {
      for (const [attr, spec] of Object.entries(other.attributes || {})) {
        if (spec.type !== "reference" || spec.entity !== this.name) continue;
        const count = (await this.engine.readAll(other.name)).filter((r) => String(r[attr]) === id).length;
        if (count) throw conflict(`${this.name} ${id} is still referenced by ${count} ${other.name} record${count === 1 ? "" : "s"} (${attr})`);
      }
    }
  }

  /** Refuses the change: in a `code` rule's method, the operation's designed refusal for that rule; elsewhere, 422 business-rule. */
  refuse(message: string): never {
    throw new RuntimeError(422, message, [], { code: "business-rule" });
  }

  // ---- hooks: the usual place to add behaviour ----
  //
  // Each runs the handlers of the entity's Features. An override does its own work and calls
  // `super.<hook>(…)`, before or after it; an override that does not is an error when the hook runs.

  async beforeQuery(query: Query, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.BeforeQuery, query, ctx); }
  async afterQuery(rows: Rec[], ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterQuery, rows, ctx); }
  async beforeCreate(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.BeforeCreate, record, ctx); }
  async afterCreate(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterCreate, record, ctx); }
  async beforeUpdate(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.BeforeUpdate, record, ctx); }
  async afterUpdate(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterUpdate, record, ctx); }
  async beforeTransition(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.BeforeTransition, record, ctx); }
  async afterTransition(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterTransition, record, ctx); }
  async beforeDelete(current: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.BeforeDelete, current, ctx); }
  async afterDelete(record: Rec, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterDelete, record, ctx); }
  // At commit time, each gets the transaction's data as one JSON object: every operation it carried
  // out, in order, with its records ({ id, operation, principal, operations: [{ entity, action, id,
  // record, before, changed, … }] }). In beforeCommit, `ctx.tx` still reads inside the transaction.
  async beforeCommit(data: TransactionData, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.BeforeCommit, data, ctx); }
  async afterCommit(data: TransactionData, ctx: Context): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterCommit, data, ctx); }
  async afterRollback(data: TransactionData, ctx: Context, error: unknown): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterRollback, data, ctx, error); }
  async afterTransaction(data: TransactionData, ctx: Context, outcome: "committed" | "rolledBack"): Promise<void> { await this.handlers.fire(LifecyclePoint.AfterTransaction, data, ctx, outcome); }
}
