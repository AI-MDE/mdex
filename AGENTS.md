# Working on mdex (the runtime, pages, auth, help)

This repository is the framework every MDE application runs on. Its development policy, like OWF's:

**With every change, mandatory:**

1. **Read first**: the code, its tests, and [features.yml](features.yml) and [rules.yml](rules.yml), before changing anything.
2. **Test scenarios**: add or update an automated test for each behaviour you change. A test's title names the rule it
   proves: `@holds:<id>` (the rule holds) and `@never:<id>` (what the rule forbids doesn't happen). (`@rule:<id>` is an
   application's business rule, the Method's tag; not ours.)
3. **[features.yml](features.yml)**: what the packages do, a feature each: its area, what it does, and where it is coded,
   documented and tested. Add a feature, or update its paths and words.
4. **[rules.yml](rules.yml)**: how they behave, one rule each, its features, and its status: `holds` (proved: a
   `@holds` test, and a `@never` test when it says `never`), `decision` (proposed, the code does otherwise today), or
   `open`.
5. **Version and changelog**: the package's `package.json` version, and an entry in [CHANGELOG.md](CHANGELOG.md).
6. **Check**: `npm test` (it includes `packages/runtime/test/catalog.test.js`, which fails on a broken catalog
   reference, a rule that holds with no test, or a test naming no rule), and the typecheck (`npx tsc --noEmit -p
   packages/runtime`). Node runs the TypeScript by stripping its types: no `enum`, namespace or parameter property
   (a const object and a type instead); load a changed module once (`node -e "import('…')"`).
7. **Report** what was run and its result: PASS, FAIL, or NOT RUN. Never claim a check that wasn't run.
8. **Commit and push only when asked.**

**The runtime and pages use the design exactly as written**: no business logic, matching, fallbacks or names of their
own. What the design leaves out is a fault the design's checks report (`mde verify`), not something the runtime guesses.
