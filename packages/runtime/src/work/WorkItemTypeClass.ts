import { ListEntryClass } from "./ListEntryClass.ts";
import { WorkItemsConcept } from "./WorkItemsConcept.ts";

/** What a work item is called: Feedback, Complaint, Task … (work-items.md, WorkItemType). */
export class WorkItemTypeClass extends ListEntryClass {
  static readonly concept = WorkItemsConcept.WorkItemType;
}
