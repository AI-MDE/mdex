import test from "node:test";
import assert from "node:assert/strict";
import { authorizationDecision, assertAuthorized } from "../src/engine/authorization.ts";

function entityWith(authorization, rules) {
  return { name: "Employee", authorization, rules };
}

test("an entity with no Authorization allows everyone; once it has one, an operation it does not list is refused", () => {
  assert.equal(authorizationDecision(entityWith(undefined), "list", "", undefined).allowed, true);
  const decision = authorizationDecision(entityWith({}), "list", ["manager"], undefined);
  assert.equal(decision.allowed, false);
  assert.match(decision.reason, /No role is granted Employee.list/);
});

test("a declared policy requires a role", () => {
  const entity = entityWith({ create: { "HR-Admin": "Yes" } });
  const decision = authorizationDecision(entity, "create", "", undefined);
  assert.equal(decision.allowed, false);
  assert.match(decision.reason, /role is required/);
});

test("Yes explicitly allows a role", () => {
  const entity = entityWith({ create: { "HR-Admin": "Yes" } });
  assert.equal(authorizationDecision(entity, "create", "HR-Admin", undefined).allowed, true);
});

test("No, or an unlisted role, denies", () => {
  const entity = entityWith({ create: { "HR-Admin": "Yes", Manager: "No" } });
  assert.equal(authorizationDecision(entity, "create", "Manager", undefined).allowed, false);
  assert.equal(authorizationDecision(entity, "create", "Intern", undefined).allowed, false, "a role with no entry is denied, not allowed");
});

test("Conditional with a rule reference is allowed only when the rule's when-clause holds against the record", () => {
  const entity = entityWith(
    { update: { Manager: { value: "Conditional", rule: "active-only" } } },
    { "active-only": { when: { status: "Active" } } }
  );
  assert.equal(authorizationDecision(entity, "update", "Manager", { status: "Active" }).allowed, true);
  assert.equal(authorizationDecision(entity, "update", "Manager", { status: "Terminated" }).allowed, false);
});

test("Conditional with an expression (not yet executable) is denied, not silently allowed", () => {
  const entity = entityWith({ update: { Manager: { value: "Conditional", expression: "record.status === 'Active'" } } });
  const decision = authorizationDecision(entity, "update", "Manager", { status: "Active" });
  assert.equal(decision.allowed, false);
  assert.match(decision.reason, /not executable yet/);
});

test("a malformed Conditional definition (missing rule/expression) is denied, not thrown as a crash", () => {
  const entity = entityWith({ update: { Manager: "Conditional" } });
  const decision = authorizationDecision(entity, "update", "Manager", {});
  assert.equal(decision.allowed, false);
  assert.match(decision.reason, /no condition/);
});

test("assertAuthorized throws a 403 with the decision's reason when denied, and returns quietly when allowed", () => {
  const entity = entityWith({ delete: { "HR-Admin": "Yes" } });
  assert.doesNotThrow(() => assertAuthorized(entity, "delete", "HR-Admin", undefined));
  assert.throws(() => assertAuthorized(entity, "delete", "Manager", undefined), error => {
    assert.equal(error.status, 403);
    assert.match(error.message, /not allowed/);
    return true;
  });
});

// The super-user (AUTH_SUPER_USER_ROLE, src/engine/SuperUserAuthorizer.ts, mde specs/design/framework/super-user.md).
import { SuperUserAuthorizer } from "../src/engine/SuperUserAuthorizer.ts";

test("the super-user passes every check around the application's Authorizer; everyone else meets it unchanged", () => {
  const entity = { name: "Review", authorization: { list: { manager: "Yes" }, update: { manager: "Yes" } } };
  const own = { mine: () => true };
  const inner = {
    authorize: (p, e, op) => ({ allowed: p.roles.includes("manager"), reason: `${p.roles[0]} is not allowed to run ${e.name}.${op}.` }),
    restrict: () => own.mine,
  };
  const lines = [];
  const log = { info: (m) => lines.push(`info ${m}`), debug: (m) => lines.push(`debug ${m}`) };
  const a = SuperUserAuthorizer.around(inner, "superUser", log);
  const su = { id: "ann", name: "Ann", roles: ["SuperUser"] }, clerk = { id: "bob", name: "Bob", roles: ["clerk"] }, manager = { id: "cy", name: "Cy", roles: ["manager"] };
  assert.equal(a.authorize(su, entity, "update").allowed, true, "any case of the role");
  assert.match(a.authorize(su, entity, "update").reason, /^Super-user \(SuperUser is not allowed/);
  assert.equal(a.restrict(su, entity), null, "every record");
  assert.equal(a.authorize(clerk, entity, "update").allowed, false);
  assert.equal(a.restrict(clerk, entity), own.mine, "the application's restriction, for everyone else");
  assert.deepEqual(a.authorize(manager, entity, "list"), inner.authorize(manager, entity, "list"), "a grant that allows: its decision unchanged");
  a.authorize(su, entity, "list");
  assert.deepEqual(lines.map((l) => l.split(" ").slice(0, 4).join(" ")), ["info ann passed Review.update:", "info ann passed Review.update:", "debug ann passed Review.list:"], "a change at info, a read at debug");
  assert.equal(SuperUserAuthorizer.around(inner, undefined), inner, "no role configured: the application's Authorizer itself");
  assert.equal(SuperUserAuthorizer.around(inner, "  "), inner);
});
