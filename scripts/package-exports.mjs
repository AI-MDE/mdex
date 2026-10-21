#!/usr/bin/env node
// A package's `exports` (and `bin`) name its source in this repository, so nothing needs building to
// run it: Node strips the types, Vite transforms it for the browser (docs/start-without-building.md).
// Node does not strip types inside node_modules, so a package installed from npm needs its built
// files: when a package is packed (`npm pack`, `npm publish`), its `prepack` runs this with `dist`,
// and its `postpack` with `src`, back.
//
//   node ../../scripts/package-exports.mjs dist     (in a package's folder: name dist/ for packing)
//   node ../../scripts/package-exports.mjs src      (back to the source)
import fs from "node:fs";
import path from "node:path";

const to = process.argv[2];
if (to !== "dist" && to !== "src") throw new Error("Say `dist` or `src`");
const file = path.resolve("package.json");
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));

/** One target, as source or as built: `./src/a/b.ts` (or `.js`, as written) ↔ `./dist/a/b.js` (`.d.ts` for types). */
function target(value, types) {
  const rel = value.replace(/^\.\//, "").replace(/^(src|dist)\//, "").replace(/(\.d)?\.(ts|js)$/, "");
  if (to === "dist") return `./dist/${rel}${types ? ".d.ts" : ".js"}`;
  // The source file as it is: TypeScript, or a JavaScript module the source has as such.
  return fs.existsSync(path.resolve("src", `${rel}.ts`)) ? `./src/${rel}.ts` : `./src/${rel}.js`;
}

for (const entry of Object.values(pkg.exports ?? {})) {
  if (entry.types) entry.types = target(entry.types, true);
  if (entry.default) entry.default = target(entry.default, false);
}
for (const [name, bin] of Object.entries(pkg.bin ?? {})) pkg.bin[name] = target(bin, false).replace(/^\.\//, "");

fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
console.log(`${pkg.name}: exports name ${to}/`);
