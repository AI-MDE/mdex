---
type: use-case
title: Coordinate case work
---

# Coordinate case work

## Goal

People can agree and track the follow-up work needed for a business situation, with clear responsibility and a dated discussion.

## Actors

- [HR Administrator](../../../roles/hr-administrator.md) — primary actor when employee records need follow-up.
- [People Manager](../../../roles/people-manager.md) — primary actor when performance discussions need follow-up.
- [Project Coordinator](../../../roles/project-coordinator.md) — primary actor when client or project work needs follow-up.

Each role may independently initiate and maintain a shared case. An Employee or ClientContact is an assignee, not automatically a login user or a recipient of a notification.

## Trigger

A business situation requires work that has no predefined process.

## Preconditions

The user has selected an application role; referenced records exist. Opening a related record remains subject to its original read permission.

## Objects involved

- Driving: the business situation, represented by a Case and its existing business objects.
- Result: Activities, their assignments and append-only ActivityComments.
- Supporting: Employees and ClientContacts available for assignment.
- Impacted: an Activity becomes completed; the related business objects are not changed by completing work.

## Flow

1. The user creates or selects a named case; the system shows its activities.
   - [Case](../case/case.md) — Read, Create, Update
   - [Activity](../case/activity.md) — Read
2. The user links relevant business objects; the system validates each reference and retains it on the case.
   - [CaseObject](../case/case-object.md) — Read, Create
3. The user adds an activity describing the required work; the system records its creation date and created status.
   - [Activity](../case/activity.md) — Create
4. The user selects an Employee or ClientContact, or leaves the work unassigned; the system records the assignment.
   - [Employee](../../employee-records/employee/employee.md) — Read
   - [ClientContact](../../project-assignments/client/client-contact.md) — Read
   - [Activity](../case/activity.md) — Update
5. The user views or edits the activity and adds comments; the system retains each comment with its author and creation date.
   - [Activity](../case/activity.md) — Read, Update
   - [ActivityComment](../case/activity-comment.md) — Read, Create
6. The user completes an activity; the system records completed status and the processed date, preserving the rest of the case work.
   - [Activity](../case/activity.md) — Update

## Alternatives / Conditions

- **At 2, the reference is missing or duplicated** — The system refuses the link and retains the case → back to 2.
- **At 3 or 5, required text is blank** — The system refuses the change and retains entered text → back to that step.
- **At 4, both assignee kinds are supplied** — The system refuses the assignment → back to 4.
- **At 5 or 6, another user changed the activity** — The system refuses the stale edit, preserves input and asks the user to reload → back to 5.
- **At any step, the user cancels an unsaved form** — That change is discarded; earlier saved work remains → **Deferred**.
- **At 6, other work remains** — The case remains available for further activities → **Partially resolved**.

## Outcome

- **Tracked** — The situation has explicit activities, responsibility and discussion; completed work has a processed date. Completing activities does not automatically resolve or close the case.
- **Deferred** — Existing work remains available without the cancelled change.
- **Partially resolved** — Completed activities coexist with work that is still created.

## Acceptance conditions

- A case can reference a project, an assignment and a review together without copying their business data.
- An unassigned activity is created; assigning an employee and later a contact replaces the previous assignee.
- Completion sets the processed date once; later edits do not change either timestamp or reopen work.
- A stale edit changes nothing; comments remain separate immutable entries with system-recorded author and date.
