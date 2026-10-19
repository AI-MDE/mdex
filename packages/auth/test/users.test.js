import test from "node:test";
import assert from "node:assert/strict";
import { User, UserStatus, MemoryUserStore, UserAccountMapping, UserProvisioner, Principal, AuthError } from "../src/index.ts";

const employees = new UserAccountMapping({ entity: "Employee", config: { email: "email", name: "fullName", roles: ["employee"] }, isActive: (r) => !r.endDate });
const contacts = new UserAccountMapping({ entity: "ClientContact", config: { email: "email", name: "name", roles: ["clientApprover"] } });

test("a user's roles are its own and its active links'", () => {
  const user = User.create({ email: " Maya@Example.com ", roles: ["hrAdministrator"] });
  assert.equal(user.email, "maya@example.com");
  assert.equal(user.canLogIn, true);
  user.link("Employee", "e1", ["employee"]);
  user.link("ClientContact", "c1", ["clientApprover"], false);
  assert.deepEqual(user.roles.sort(), ["employee", "hrAdministrator"]);
  user.setOwnRoles([]);
  user.deactivateLink("Employee", "e1");
  assert.deepEqual(user.roles, []);
  assert.equal(user.canLogIn, false, "no role left: cannot log in");
});

test("a disabled user cannot log in whatever its roles", () => {
  const user = User.create({ email: "a@b.c", roles: ["employee"] });
  user.setStatus(UserStatus.Disabled);
  assert.equal(user.canLogIn, false);
});

test("a profile never carries the password hash", () => {
  const user = User.create({ email: "a@b.c" });
  user.setPasswordHash("scrypt$secret");
  const profile = user.toProfile();
  assert.equal(profile.hasPassword, true);
  assert.equal("passwordHash" in profile, false);
  assert.equal(JSON.stringify(profile).includes("secret"), false);
});

test("a record with an email gets a user, linked, with the mapping's roles", async () => {
  const store = new MemoryUserStore(), provisioner = new UserProvisioner(store);
  const user = await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "Maya@example.com" });
  assert.equal(user.name, "Maya Chen");
  assert.deepEqual(user.roles, ["employee"]);
  assert.equal((await store.findByRecord("Employee", "e1")).id, user.id);
  const principal = Principal.ofUser(user);
  assert.equal(principal.recordOf("Employee"), "e1");
});

test("an Employee and a Client Contact with the same email are one user, with both roles", async () => {
  const store = new MemoryUserStore(), provisioner = new UserProvisioner(store);
  const a = await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "maya@example.com" });
  const b = await provisioner.recordSaved(contacts, { id: "c1", name: "Maya Chen", email: "MAYA@example.com" });
  assert.equal(a.id, b.id);
  assert.deepEqual(b.roles.sort(), ["clientApprover", "employee"]);
  assert.equal((await store.list()).length, 1);
});

test("a changed email moves the link to the user with the new email", async () => {
  const store = new MemoryUserStore(), provisioner = new UserProvisioner(store);
  const before = await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "maya@old.com" });
  const after = await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "maya@new.com" });
  assert.notEqual(after.id, before.id);
  assert.equal((await store.get(before.id)).hasLink("Employee", "e1"), false);
  assert.equal((await store.findByRecord("Employee", "e1")).email, "maya@new.com");
});

test("a changed name follows the record", async () => {
  const store = new MemoryUserStore(), provisioner = new UserProvisioner(store);
  await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "maya@example.com" });
  const user = await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Lee", email: "maya@example.com" });
  assert.equal(user.name, "Maya Lee");
});

test("a record no longer active, or removed, keeps its link inactive", async () => {
  const store = new MemoryUserStore(), provisioner = new UserProvisioner(store);
  await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "maya@example.com" });
  const left = await provisioner.recordSaved(employees, { id: "e1", fullName: "Maya Chen", email: "maya@example.com", endDate: "2026-01-31" });
  assert.equal(left.canLogIn, false);
  assert.equal(left.hasLink("Employee", "e1"), true);
  await provisioner.recordSaved(contacts, { id: "c1", name: "Maya Chen", email: "maya@example.com" });
  await provisioner.recordRemoved(contacts, { id: "c1" });
  const user = await store.findByRecord("ClientContact", "c1");
  assert.equal(user.links.find((l) => l.entity === "ClientContact").active, false);
  assert.equal(user.canLogIn, false);
});

test("a record with no email has no user, unless the mapping requires one", async () => {
  const store = new MemoryUserStore(), provisioner = new UserProvisioner(store);
  assert.equal(await provisioner.recordSaved(employees, { id: "e1", fullName: "No Mail" }), undefined);
  const required = new UserAccountMapping({ entity: "Employee", config: { email: "email", required: true } });
  await assert.rejects(provisioner.recordSaved(required, { id: "e2" }), (e) => e instanceof AuthError && e.status === 400);
  await assert.rejects(provisioner.recordSaved(employees, { id: "e3", email: "not-an-email" }), (e) => e instanceof AuthError && e.status === 400);
});

test("a store refuses a second user with the same email", async () => {
  const store = new MemoryUserStore();
  await store.save(User.create({ email: "a@b.c" }));
  await assert.rejects(store.save(User.create({ email: "a@b.c" })), (e) => e.status === 409);
});
