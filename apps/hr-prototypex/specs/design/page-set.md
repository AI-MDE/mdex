---
type: design
title: HR-Prototype page set
---

# HR-Prototype page set

## Prototype page set

All routes are relative to the configured base path. Home is one route with a landing view per role. Each form preserves input on refusal; cancellation returns to its origin without committing its final action. A Client explicitly registered during project preparation remains available. Menu and related links follow generated authorization.

<a id="home"></a>

### Home

`/` — Role-specific dashboards (Dashboard canvas), each with three Critical Success Factor panels and its use-case launcher. Roles: All three roles. Links: [Employees](#employees) (browse employees), [Performance reviews](#reviews) (browse reviews), [Clients](#clients) (browse clients), [Projects](#projects) (browse projects), [Establish employee record](#establish) (establish employee), [Correct employee details](#correct) (correct details), [Record performance discussion](#discuss) (record discussion), [Prepare client project](#prepare) (prepare project), [Assign employee to project](#assign) (assign employee).

<a id="employees"></a>

### Employees

`/employees` — Employee list and selection. Roles: All three roles. Links: [Employee profile](#employee) (open employee).

<a id="employee"></a>

### Employee profile

`/employees/:id` — Employee detail; HR correction; permitted related records. Roles: All three roles. Links: [Performance review](#review) (open permitted review), [Project profile](#project) (open permitted project), [Correct employee details](#correct) (correct details), [Record performance discussion](#discuss) (record discussion).

<a id="reviews"></a>

### Performance reviews

`/performance-reviews` — Review list. Roles: People Manager. Links: [Performance review](#review) (open review).

<a id="review"></a>

### Performance review

`/performance-reviews/:id` — Review detail and assessed employee/reviewer links. Roles: People Manager. Links: [Employee profile](#employee) (open assessed employee or reviewer).

<a id="clients"></a>

### Clients

`/clients` — Client list. Roles: Project Coordinator. Links: [Client profile](#client) (open client).

<a id="client"></a>

### Client profile

`/clients/:id` — Client detail and related projects. Roles: Project Coordinator. Links: [Project profile](#project) (open related project).

<a id="projects"></a>

### Projects

`/projects` — Project list. Roles: Project Coordinator. Links: [Project profile](#project) (open project).

<a id="project"></a>

### Project profile

`/projects/:id` — Project detail with assignment panel and related client/employee links. Roles: Project Coordinator. Links: [Client profile](#client) (open client), [Employee profile](#employee) (open assigned employee), [Assign employee to project](#assign) (assign employee).

<a id="establish"></a>

### Establish employee record

`/establish-employee-record` — Employee entry, duplicate check, confirmation and result. Roles: HR Administrator. Links: [Employee profile](#employee) (created or existing record).

<a id="correct"></a>

### Correct employee details

`/correct-employee-details` — Select employee, edit, confirm and result. Roles: HR Administrator. Links: [Employee profile](#employee) (updated record).

<a id="discuss"></a>

### Record performance discussion

`/record-performance-discussion` — Select employees, read previous reviews, enter discussion, confirm and result. Roles: People Manager. Links: [Performance review](#review) (recorded discussion).

<a id="prepare"></a>

### Prepare client project

`/prepare-client-project` — Select/register client, enter project, confirm and result. Roles: Project Coordinator. Links: [Project profile](#project) (created or existing project).

<a id="assign"></a>

### Assign employee to project

`/assign-employee-to-project` — Select project/employee, inspect commitments, enter allocation, confirm and result. Roles: Project Coordinator. Links: [Project profile](#project) (assignment recorded).

## Source

[Requirements and use cases](../requirements/domain.md) define the business behavior; [authorization](authorization.json) supplies grants. [Navigation](diagrams/navigation.md) draws this page set.

## Dashboard measures and drill-down

The role Specs own measures, targets, populations and actions: [HR Administrator](../requirements/roles/hr-administrator.md#critical-success-factors), [People Manager](../requirements/roles/people-manager.md#critical-success-factors), [Project Coordinator](../requirements/roles/project-coordinator.md#critical-success-factors). Panels follow their order. Each shows qualifying/eligible records, percentage against 100%, and textual On target / At risk / Missed, or No applicable records. Refresh reloads authorized data; errors never render zero measures. The snapshot uses today's UTC date. No historical trend is shown: this slice stores no historical snapshots or edit history.

Home is the default after role selection; only that role's factors are shown. Each panel links to a filtered attention list and its corrective workflow. Each attention row opens its record and a workflow with that exact employee/project preselected; no arbitrary record is selected. Empty lists explicitly say no records need attention.

Employee attention filters: `/employees?factor=employee-identity`, `employee-contact`, `employee-role` for HR; `discussion-recency`, `discussion-strengths`, `discussion-development` for managers. Project attention filters: `/projects?factor=delivery-today`, `starts-week`, `starts-month` for coordinators. Query parameters refine existing list routes. Unknown or other-role filters are refused. Clear filter restores the full authorized list.


<a id="cases"></a>

### Cases

`/cases` — Shared case list and new-case form, available to all three roles. Optional objectType/objectId query parameters show cases linked to a selected business record. Creation saves the case (a work item of type Case); the selected record is offered for linking on its detail page. Links: [Case tasks](#case).

<a id="case"></a>

### Case tasks

`/cases/:id` — Edit the case, link one or more existing business records (WorkItem.link), view/filter its tasks by status and Responsible, add a task (WorkItem.create), edit it and change its type (WorkItem.update, WorkItem.reclassify), assign or unassign its Responsible (Assignment.assign, Assignment.unassign), complete it (WorkItem.complete), and add comments (Comment.add). All three roles participate in shared cases. Responsible choices are Employees and ClientContacts. A role links only records it may read, and related-record links open only those. Created and completed dates are displayed; comments show the demo user's role and date. Empty states, errors and pending writes are explicit; refused edits retain input. Cancellation affects only the unsaved form. Links: [Cases](#cases), permitted related record profiles.

### Assignment profile

`/assignments` and `/assignments/:id` — Existing assignments can be browsed and opened from a project, then used as case context. Roles: Project Coordinator. The assignment label is responsibility and start date. Every business-record profile has a View case activities link to the relevant filtered case list.
<a id="requests"></a>

### Assignment requests

`/requests` ? Coordinator submits fixed terms and selects approvers. Employee/manager decisions run in parallel; client approval follows. Selected request shows status, decisions and append-only history. Roles: Project Coordinator, Employee, People Manager, Client Approver. `/assign-employee-to-project` opens this same working page.

