// The repository's catalogs (features.yml, rules.yml at its root): every reference there, every rule that holds proved
// by a test (@holds:<id>, and @never:<id> when it says never), no test naming a rule that isn't there. AGENTS.md: kept
// with every change.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Catalog } from "../src/testing/Catalog.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

test("the catalogs: features.yml and rules.yml are whole, and every rule that holds is proved by a test", () => {
  const catalog = new Catalog(ROOT, { testDirs: ["packages/runtime/test", "packages/pages/test", "packages/auth/test", "packages/help/test"] });
  assert.deepEqual(catalog.problems(), []);
});

test("the checker refuses a broken catalog: a missing path, a rule that holds with no test, a tag naming no rule, a wrong area", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  // tags assembled here, so this file carries none the real catalog check would read
  const H = "@" + "holds:", N = "@" + "never:";
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-"));
  fs.mkdirSync(path.join(root, "test"));
  fs.writeFileSync(path.join(root, "features.yml"), "areas:\n  a: An area\nfeatures:\n  - id: f1\n    area: a\n    name: \"F1\"\n    what: \"Does it.\"\n    code: [src/missing.ts]\n    tests: [test/x.test.js]\n");
  fs.writeFileSync(path.join(root, "rules.yml"), "areas:\n  a: An area\nrules:\n  - id: r1\n    area: a\n    feature: [f1]\n    rule: \"It holds.\"\n    never: \"it breaks\"\n    status: holds\n  - id: r2\n    area: b\n    rule: \"Open.\"\n    status: open\n");
  fs.writeFileSync(path.join(root, "test", "x.test.js"), `test('${H}r9 a rule that is not there')\n`);
  const problems = new Catalog(root, { testDirs: ["test"] }).problems();
  assert.deepEqual(problems.map((p) => p.replace(/\\/g, "/")), [
    "features.yml: f1's code src/missing.ts is not there",
    `rules.yml: r1 holds, but no test proves it (${H}r1 in a test's title)`,
    `rules.yml: r1 says never, but no test shows it doesn't happen (${N}r1)`,
    "rules.yml: r2's area b is not among its areas",
    `test/x.test.js: ${H}r9 names no rule in rules.yml`,
  ]);
});
