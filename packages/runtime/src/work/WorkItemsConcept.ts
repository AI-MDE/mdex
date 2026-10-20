/** The concepts the work-items and comments Features contribute (method/optional-features/collaboration). */
export const WorkItemsConcept = {
  WorkItem: "WorkItem", WorkItemType: "WorkItemType", Assignment: "Assignment", AssignmentType: "AssignmentType", Link: "Link", Comment: "Comment",
} as const;

export type WorkItemsConceptValue = (typeof WorkItemsConcept)[keyof typeof WorkItemsConcept];

/** The Features, by id. */
export const ContributingFeature = { WorkItems: "work-items", Comments: "comments" } as const;

/** A work item's lifecycle (its `status`). */
export const WorkItemStatus = { Open: "open", Completed: "completed", Cancelled: "cancelled" } as const;

/** Where a work item came from. */
export const WorkItemOrigin = { Entered: "entered", Website: "website", Workbench: "workbench", Comment: "comment", Process: "process", Import: "import" } as const;
