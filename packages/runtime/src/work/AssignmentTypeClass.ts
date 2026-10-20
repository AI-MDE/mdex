import { ListEntryClass } from "./ListEntryClass.ts";
import { WorkItemsConcept } from "./WorkItemsConcept.ts";

/** How an assignee is involved: Responsible, Approver, Candidate … (work-items.md, AssignmentType). */
export class AssignmentTypeClass extends ListEntryClass {
  static readonly concept = WorkItemsConcept.AssignmentType;
}
