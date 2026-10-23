// Process mode in the runtime (src/process/, src/http/ProcessRoutes.ts, IdempotentRequests.ts): the
// engine's machine principal, the deployment manifest, the adapter's loading, and Idempotency-Key.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Auth, AuthSettings, AuthMode, MemoryUserStore, Principal } from "@ai-mde/auth";
import { RuntimeAuth, MACHINE_HEADER } from "../src/auth/RuntimeAuth.ts";
import { ProcessDeployer } from "../src/process/ProcessDeployer.ts";
import { ProcessAdapters } from "../src/process/ProcessAdapters.ts";
import { IdempotentRequests } from "../src/http/IdempotentRequests.ts";
import { JsonStore } from "../src/store/JsonStore.ts";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "processes-"));
const local = () => new Auth({ settings: new AuthSettings({ mode: AuthMode.Local, secret: "s".repeat(48) }), users: new MemoryUserStore() });

test("processes: the machine token is the engine's own principal, with its role, not a bypass; any other value is no one", async () => {
  const principal = new Principal({ id: "process-engine", name: "Process engine", roles: ["processEngine"] });
  const auth = new RuntimeAuth({ auth: local(), machine: { token: "t".repeat(43), principal } });
  const caller = await auth.callerOf({ headers: { [MACHINE_HEADER]: "t".repeat(43) } });
  assert.deepEqual([caller.principal.id, caller.principal.roles, !!caller.bypass], ["process-engine", ["processEngine"], false]);
  assert.equal(await auth.callerOf({ headers: { [MACHINE_HEADER]: "wrong" } }), null);
  assert.equal(await new RuntimeAuth({ auth: local() }).callerOf({ headers: { [MACHINE_HEADER]: "t".repeat(43) } }), null, "no machine identity: the header names no one");
});

test("processes: the manifest names each process, its version and file; a malformed entry is an error naming it", async () => {
  const dir = tmp();
  assert.deepEqual(ProcessDeployer.deploymentsIn(dir), [], "no manifest: no processes");
  fs.writeFileSync(path.join(dir, "p.bpmn"), "<xml/>");
  fs.writeFileSync(path.join(dir, "processes.json"), JSON.stringify({ $comment: "x", purchase: { version: "2", file: "p.bpmn" } }));
  const deployed = [];
  await ProcessDeployer.deploy({ deploy: async (d, c) => { deployed.push([d.processKey, d.version, d.bpmnXml, c.principalId]); } }, dir, "System");
  assert.deepEqual(deployed, [["purchase", "2", "<xml/>", "System"]]);
  fs.writeFileSync(path.join(dir, "processes.json"), JSON.stringify({ purchase: { file: "p.bpmn" } }));
  assert.throws(() => ProcessDeployer.deploymentsIn(dir), /purchase needs \{ "version"/);
});

test("processes: an adapter that is not installed, or exports no createProcessEngine, stops the start with why", async () => {
  await assert.rejects(ProcessAdapters.load("@ai-mde/no-such-adapter", tmp()), /is not installed/);
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "adapter.mjs"), "export const nothing = 1;");
  await assert.rejects(ProcessAdapters.load("./adapter.mjs", dir), /does not export createProcessEngine/);
  assert.equal(ProcessAdapters.specifier("bpmn"), "@ai-mde/process-bpmn");
});

test("Idempotency-Key: a repeat by the same caller to the same path gets the first answer; another caller or path runs", async () => {
  const store = new JsonStore({ entities: new Map() }, path.join(tmp(), "data.json"));
  const requests = new IdempotentRequests(store);
  let runs = 0;
  const call = async (caller, url = "/processes/instances") => {
    const req = { method: "POST", url, headers: { "idempotency-key": "k1" } };
    const res = { statusCode: 200, headers: {}, body: undefined,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, end(b) { this.body = b; return this; } };
    const key = IdempotentRequests.keyOf(req, caller);
    await requests.run(key, req, res, async () => { runs++; res.statusCode = 201; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ run: runs })); });
    return res;
  };
  const first = await call("ana"), again = await call("ana");
  assert.deepEqual([first.statusCode, JSON.parse(first.body).run], [201, 1]);
  assert.deepEqual([again.statusCode, JSON.parse(again.body).run, again.headers["idempotent-replayed"]], [201, 1, "true"]);
  assert.equal(JSON.parse((await call("bo")).body).run, 2, "another caller's key is its own");
  assert.equal(JSON.parse((await call("ana", "/processes/messages")).body).run, 3, "another path is another request");
  assert.equal(IdempotentRequests.keyOf({ method: "GET", url: "/x", headers: { "idempotency-key": "k" } }, "ana"), null, "a read has none");
});

test("processes: the design's processes are deployed (each capability's processes, its file beside its design); app/processes wins for a key", () => {
  const specs = path.join(tmp(), "specs"), cap = path.join(specs, "design", "capabilities", "claims");
  fs.mkdirSync(path.join(cap, "processes"), { recursive: true });
  fs.writeFileSync(path.join(cap, "processes", "handle-claim.bpmn"), "<a/>");
  fs.writeFileSync(path.join(cap, "design.json"), JSON.stringify({ processes: { "handle-claim": { realizes: "x", title: "X", version: "3", file: "processes/handle-claim.bpmn" } } }));
  assert.deepEqual(ProcessDeployer.deploymentsOfDesign(specs).map((d) => [d.processKey, d.version]), [["handle-claim", "3"]]);
  const app = tmp();
  fs.writeFileSync(path.join(app, "h.bpmn"), "<b/>");
  fs.writeFileSync(path.join(app, "processes.json"), JSON.stringify({ "handle-claim": { version: "4", file: "h.bpmn" } }));
  assert.deepEqual(ProcessDeployer.deployments(specs, app).map((d) => [d.processKey, d.version]), [["handle-claim", "4"]]);
  fs.writeFileSync(path.join(cap, "design.json"), JSON.stringify({ processes: { gone: { version: "1", file: "processes/gone.bpmn" } } }));
  assert.throws(() => ProcessDeployer.deploymentsOfDesign(specs), /gone's file processes\/gone.bpmn does not exist/);
});
