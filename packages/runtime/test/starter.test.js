// The starter (src/starter/Starter.ts): the files every application on the runtime begins with. Its package.json
// declares the Method's script roles (method/features/server/app-runtime-scripts.md), each filled by the App Runner,
// so mde verify and the Workbench call them by role and no agent writes them by hand.
import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { Starter } from "../src/starter/Starter.ts";

test("the starter's package.json declares every Method script role, each run by the App Runner", () => {
  const files = new Starter({ name: "Order Desk", project: path.join(os.tmpdir(), "order-desk") }).files();
  const { scripts } = JSON.parse(files["package.json"]);
  assert.deepEqual(
    Object.fromEntries(Object.entries(scripts).filter(([k]) => k.startsWith("mde:"))),
    { "mde:install": "npm install", "mde:build": "mdex-app build", "mde:test": "mdex-app test", "mde:start": "mdex-app start", "mde:health": "mdex-app status" },
  );
  assert.equal(scripts.start, "mdex-app start", "and the App Runner's own names stay");
  assert.equal(scripts.verify, "mdex-app verify");
});
