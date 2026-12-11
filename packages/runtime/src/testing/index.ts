// Runtime import boundary: testing. An application's scenarios, in Gherkin and the generic steps
// (src/testing/steps.ts), run against its runtime on a store of their own, and reported as Cucumber
// JSON for `mde verify`. The command is `mdex-scenarios` (testing-cli.ts).
export { runScenarios, mergeReports } from "./runner.ts";
export type { RunOptions, Persistence, CucumberFeature } from "./runner.ts";
export { parseFeature, rowsOf } from "./gherkin.ts";
export { STEPS } from "./steps.ts";
export { measureCoverage, type Coverage } from "./coverage.ts";
export { Catalog, CatalogYaml, RuleStatus, type CatalogFile } from "./Catalog.ts";
