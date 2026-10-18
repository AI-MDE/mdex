// HR-Prototype's own code for the MDE runtime (method/metamodel/design/entity-class.md). The runtime
// runs the application from its design; this module gives it what the design cannot say, and the
// runtime loads it with the model. Each entity's Entity Class is in its own file beside this one.
import { caseDetails, caseObject, activityDetails, commentDetails } from "./CaseActivities.ts";
import * as ProjectAssignment from "./ProjectAssignment.ts";

/** The functions the design's `code` rules name, by entity. */
export const entityClasses = { ProjectAssignment, Case: { caseDetails }, CaseObject: { caseObject }, Activity: { activityDetails }, ActivityComment: { commentDetails } };

