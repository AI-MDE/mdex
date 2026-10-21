// Regression tests for replaceable components and protected operation boundaries.
import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine/Engine.ts";
import { RuntimeAuth } from "../src/auth/RuntimeAuth.ts";
import { FeatureRegistry } from "../src/features/FeatureRegistry.ts";

test("authentication: constant bypass header cannot disable authorization", async () => {
  const auth = RuntimeAuth.none();
  const caller = await auth.callerOf({
    headers: { "x-mde-bypass-authorization": "1", "x-role": "user", "x-actor": "Someone" },
  });
  assert.ok(caller);
  assert.notEqual(caller.bypass, true);
});

test("feature implementations can be isolated per application", () => {
  const first = new FeatureRegistry();
  const second = new FeatureRegistry();
  first.features.delete("audit-trail");
  assert.equal(first.get("audit-trail"), undefined);
  assert.ok(second.get("audit-trail"));
});

test("nested transaction rejects a different principal, roles or bypass privilege", async () => {
  const store = { transaction: async (work) => work() };
  const engine = new Engine({ entities: new Map(), store });
  const caller = { principal: { id: "alice", name: "Alice", roles: ["reader"] } };
  await engine.transaction(caller, async () => {
    await engine.transaction({ principal: { id: "alice", roles: ["reader"], name: "Alice" } }, async () => {});
    for (const forbiddenCaller of [
      { principal: { id: "bob", name: "Bob", roles: ["reader"] } },
      { principal: { id: "alice", name: "Alice", roles: ["admin"] } },
      { ...caller, bypass: true },
    ]) {
      await assert.rejects(engine.transaction(forbiddenCaller, async () => {}), /nested transaction cannot change/);
    }
  });
});

test("persistence port imports neutral contracts, not the engine", async () => {
  const fs = await import("node:fs/promises");
  const src = await fs.readFile(new URL("../src/store/Store.ts", import.meta.url), "utf8");
  assert.ok(src.includes("../contracts/errors.ts"));
  assert.ok(!src.includes("../engine/"));
});

test("concurrent independent DI resolutions do not look like circular dependencies", async () => {
  const { Container } = await import("../src/app/Container.ts");
  const c = new Container();
  c.provide("a", async () => { await new Promise((resolve) => setTimeout(resolve, 2)); return "A"; });
  c.provide("b", async () => { await new Promise((resolve) => setTimeout(resolve, 2)); return "B"; });
  assert.deepEqual(await Promise.all([c.get("a"), c.get("b")]), ["A", "B"]);
  assert.equal(await c.get("a"), "A");
});

test("DI rejects a real circular dependency", async () => {
  const { Container } = await import("../src/app/Container.ts");
  const c = new Container();
  c.provide("a", (x) => x.get("b"));
  c.provide("b", (x) => x.get("a"));
  await assert.rejects(c.get("a"), /circle: a → b → a/);
});

test("adapter plugins resolve by capability without concrete framework imports", async () => {
  const { Container } = await import("../src/app/Container.ts");
  const c = new Container();
  c.registerPlugin({ id: "demo.mail", capability: "mail", apiVersion: 1, create: () => ({ send: async () => "ok" }) });
  const mail = await c.get("mail");
  assert.equal(await mail.send(), "ok");
  assert.throws(() => c.registerPlugin({ id: "demo.mail", capability: "mail", apiVersion: 1, create: () => null }), /Duplicate/);
  assert.throws(() => c.provide("mail", () => ({ send: async () => "override" })), /already made/);
});

test("selecting a registered adapter swaps a capability before it is constructed", async () => {
  const { Container } = await import("../src/app/Container.ts");
  const c = new Container();
  c.registerPlugin({ id: "mail.smtp", capability: "mail", apiVersion: 1, create: () => ({ kind: "smtp" }) });
  c.registerPlugin({ id: "mail.api", capability: "mail", apiVersion: 1, create: () => ({ kind: "api" }) });
  c.selectPlugin("mail", "mail.api");
  assert.equal((await c.get("mail")).kind, "api");
  assert.throws(() => c.selectPlugin("mail", "mail.smtp"), /already made/);
  assert.throws(() => c.selectPlugin("store", "mail.api"), /No adapter/);
});

test("registering an adapter never replaces an existing provider until it is selected", async () => {
  const { Container } = await import("../src/app/Container.ts");
  const c = new Container();
  c.provide("store", () => ({ kind: "built-in" }));
  c.registerPlugin({ id: "store.other", capability: "store", apiVersion: 1, create: () => ({ kind: "other" }) });
  assert.equal((await c.get("store")).kind, "built-in");
  const d = new Container();
  d.provide("store", () => ({ kind: "built-in" }));
  d.registerPlugin({ id: "store.other", capability: "store", apiVersion: 1, create: () => ({ kind: "other" }) });
  d.selectPlugin("store", "store.other");
  assert.equal((await d.get("store")).kind, "other");
});

test("the operation engine delegates entity construction to an injectable factory", () => {
  let calls = 0;
  const factory = {
    create(_host, entities, _features) {
      calls++;
      assert.equal(entities.size, 0);
      return new Map();
    },
  };
  const engine = new Engine({
    entities: new Map(),
    store: { transaction: async (fn) => fn() },
    entityFactory: factory,
  });
  assert.equal(calls, 1);
  assert.equal(engine.entities.size, 0);
});

test("nested transaction cannot switch the ownership records for the same role", async () => {
  const engine = new Engine({ entities: new Map(), store: { transaction: async (fn) => fn() } });
  const person = { principal: { id: "p1", name: "P1", roles: ["employee"], records: [{ entity: "Employee", id: "e1" }] } };
  await engine.transaction(person, async () => {
    await assert.rejects(
      engine.transaction({ principal: { id: "p1", name: "P1", roles: ["employee"], records: [{ entity: "Employee", id: "e2" }] } }, async () => {}),
      /nested transaction cannot change/
    );
  });
});

test("a logger's injected sink is retained by child-context loggers", async () => {
  const { Logger } = await import("../src/services/Logger.ts");
  const received = [];
  const logger = new Logger("application", undefined, (component, message, level) => received.push({ component, message, level }));
  logger.for("engine").info("ready");
  assert.deepEqual(received, [{ component: "engine", message: "ready", level: "info" }]);
});

test("adapter disposal uses reverse creation order and continues after errors", async () => {
  const { Container } = await import("../src/app/Container.ts");
  const seen = [];
  const c = new Container();
  c.registerPlugin({ id: "one", capability: "one", apiVersion: 1, create: () => ({
    close() { seen.push("one"); },
  }) });
  c.registerPlugin({ id: "two", capability: "two", apiVersion: 1, create: () => ({
    close() { seen.push("two"); throw new Error("adapter failure"); },
  }) });
  await c.get("one");
  await c.get("two");
  await assert.rejects(c.dispose(), /Adapter shutdown failed/);
  assert.deepEqual(seen, ["two", "one"]);
});

test("core data contracts do not import execution-layer error implementations", async () => {
  const fs = await import("node:fs/promises");
  for (const relative of ["store/Store.ts", "entity/EntityClass.ts", "entity/Transaction.ts", "work/ContributedClasses.ts"]) {
    const source = await fs.readFile(new URL(`../src/${relative}`, import.meta.url), "utf8");
    assert.ok(!source.includes('from "../engine/errors.ts"'), relative);
    assert.ok(source.includes('from "../contracts/errors.ts"'), relative);
  }
});

test("entity override cannot skip the mandatory base lifecycle", async () => {
  const { EntityClass } = await import("../src/entity/EntityClass.ts");
  const { DefaultEntityClassFactory } = await import("../src/entity/EntityClassFactory.ts");
  class UnsafeEntity extends EntityClass {
    async create() { return { id: "unsafe" }; }
  }
  const entities = new Map([["Unsafe", { name: "Unsafe", key: "id", attributes: { id: { type: "uuid" } }, features: {} }]]);
  entities.entityClasses = new Map([["Unsafe", UnsafeEntity]]);
  const factory = new DefaultEntityClassFactory();
  const host = { entities };
  const classes = factory.create(host, entities, new FeatureRegistry([]));
  await assert.rejects(classes.get("Unsafe").create({}, {}), /bypassed the mandatory/);
});
