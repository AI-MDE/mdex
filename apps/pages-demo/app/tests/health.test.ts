// The running application answers, for this project (mdex-app verify starts it and sets MDE_APP_URL).
import test from "node:test";
import assert from "node:assert/strict";

const url = process.env.MDE_APP_URL ?? `http://127.0.0.1:${process.env.MDE_RUNTIME_PORT ?? 3092}`;

test("the application is healthy", async () => {
  const health = await (await fetch(`${url}/health`)).json();
  assert.equal(health.status, "healthy");
});
