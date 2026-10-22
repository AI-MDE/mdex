// The insurance test bed on the MDE runtime. Its processes are the runtime's (MDE_PROCESSES=bpmn):
// the runtime installs the BPMN engine, deploys app/processes, and runs them on the application's
// work items, through its API, as the engine's own principal (the role processEngine, granted in
// specs/design/authorization.json). The design's subscriptions start and advance them. This module
// gives only what the design cannot say: the Claim's verifyCoverage.
import { Application } from "@ai-mde/runtime";
import { Claim } from "./Claim.ts";

export const entityClasses = { Claim };

export class InsuranceApplication extends Application {
  entityClasses = entityClasses;
}

if (import.meta.main) Application.main(InsuranceApplication);
