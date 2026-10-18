// Runtime import boundary: testing. An application's scenarios, in Gherkin and the generic steps
// (src/testing/steps.ts), run against its runtime on a store of their own, and reported as Cucumber
// JSON for `mde verify`. The command is `mdex-scenarios` (testing-cli.ts).
export { runScenarios, mergeReports } from "./src/testing/runner.ts";
export type { RunOptions, Persistence, CucumberFeature } from "./src/testing/runner.ts";
export { parseFeature, rowsOf } from "./src/testing/gherkin.ts";
export { STEPS } from "./src/testing/steps.ts";
export { measureCoverage, type Coverage } from "./src/testing/coverage.ts";
