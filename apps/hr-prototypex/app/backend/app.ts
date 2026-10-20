// HR-Prototype's own code for the MDE runtime (method/metamodel/design/entity-class.md). The runtime
// runs the application from its design; this module gives it what the design cannot say, and the
// runtime loads it with the model. Each Entity Class is a class on the runtime's EntityClass (or, for
// a concept the work-items Feature contributes, on the runtime's class for it), in its own file
// beside this one: the methods of the design's `code` rules, and hooks where a change sets a value
// of its own.
import { ProjectAssignment } from "./ProjectAssignment.ts";
import { ClientContact } from "./ClientContact.ts";
import { WorkItem, Assignment } from "./WorkItems.ts";

export const entityClasses = { ProjectAssignment, ClientContact, WorkItem, Assignment };
