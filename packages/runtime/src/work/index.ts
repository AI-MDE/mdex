// Runtime import boundary: the concepts the work-items and comments Features contribute
// (method/optional-features/collaboration/work-items.md; docs/case-work.md). An application's own
// class for one of them extends the runtime's: `class WorkItem extends WorkItemClass { … }`.
export { WorkItemClass } from "./WorkItemClass.ts";
export { WorkItemTypeClass } from "./WorkItemTypeClass.ts";
export { AssignmentClass } from "./AssignmentClass.ts";
export { AssignmentTypeClass } from "./AssignmentTypeClass.ts";
export { LinkClass } from "./LinkClass.ts";
export { CommentClass } from "./CommentClass.ts";
export { ListEntryClass } from "./ListEntryClass.ts";
export { ContributedEntityClass } from "./ContributedEntityClass.ts";
export { ContributedClasses } from "./ContributedClasses.ts";
export { Target, TARGET_PARTS } from "./Target.ts";
export { TargetKind } from "./TargetKind.ts";
export type { TargetKindValue } from "./TargetKind.ts";
export { WorkItemsConcept, ContributingFeature, WorkItemStatus, WorkItemOrigin } from "./WorkItemsConcept.ts";
export { WorkItemsSettings } from "./WorkItemsSettings.ts";
export { MyWork } from "./MyWork.ts";
export { DesignElements } from "./DesignElements.ts";
