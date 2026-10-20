---
type: user-guide
title: HR-Prototype user guide
---

# HR-Prototype user guide

HR-Prototype keeps employee records, performance discussions and client project commitments in one workspace, and lets the people involved coordinate follow-up work in shared cases. It is a local demonstration: every person and organization in it is fictional.

## Roles

You work in one role at a time. Each role sees the pages and actions its work needs:

- **HR Administrator** keeps employee records: establishes new employees and corrects their details.
- **People Manager** records performance discussions with the people they manage, and decides on assignments of their people.
- **Project Coordinator** prepares client projects and proposes who works on them.
- **Employee** decides on the assignments proposed to them.
- **Client Approver** agrees the terms of an assignment to their client's project.

HR Administrators, People Managers and Project Coordinators share cases.

## Signing in

On the welcome page, choose the role you want to work in. You can change role at any time with **Demo role** at the top of the page; the workspace then shows that role's pages.

## Finding your way

The menu on the left lists what your role works with: **Cases**, **Assignment requests**, **Overview**, and the records your role may read. The **Overview** is your starting point.

**Help** is on the right of every page: what the page is for, from this guide, and below it what you can do there in your role, what each field means, and what may stop you. **Hide help** closes it; it stays closed until you open it again.

<a id="home"></a>
## Overview

Your role's dashboard: three measures of how well your work is going, each with the records that need attention, and the work you can start from here.

![The overview](screenshots/home.png)

Open a measure's **View attention list** to see the records behind it. Each card under the measures starts one of your role's tasks.

<a id="cases"></a>
## Cases

The cases you coordinate: business situations whose follow-up work is shared. Each case has its tasks, the records it is about, and a discussion.

![The cases](screenshots/cases.png)

**Create case** starts one: give it a title, and a description of why the work is needed. **Filter by status** narrows the list. Open a case to see its tasks. See [Coordinating case work](#coordinate-case-work).

<a id="case"></a>
## A case

Everything about one case: its tasks, who is responsible for each, the records it is about, and its comments.

![A case](screenshots/case.png)

- **Add task** adds a task under the case, of type Task or Follow-up.
- **Edit / Assign task** changes a task, or makes an employee or a client contact responsible for it. A task has one responsible person at a time: assigning another ends the earlier assignment, which stays in the history.
- **Complete task** marks it done, with the date; **Cancel task** drops it. Completing every task does not complete the case.
- **Link record** says what the case is about: an employee, a client, a project, an assignment, a review or a client contact. A record is linked once.
- **Add comment** adds a dated remark under your name. Comments are never changed.

<a id="employees"></a>
## Employees

The people in the organization, with their job and employment dates.

![The employees](screenshots/employees.png)

Open an employee to see their record. An HR Administrator starts a new record from **Establish employee record** on the overview.

<a id="employee"></a>
## An employee

One employee's record: their identity, job and employment dates, and, as your role allows, their performance discussions and project commitments.

![An employee](screenshots/employee.png)

- **Correct details →** (HR Administrator) corrects the record. See [Correcting an employee's details](#correct-employee-details).
- **Record discussion →** (People Manager) records a performance discussion with them.
- **View cases →** shows the cases about this employee.

<a id="establish"></a>
## Establish an employee record

Adds a new employee, after checking they are not already recorded.

![Establishing an employee record](screenshots/establish.png)

Enter the employee's name and employment details, look at the existing employees the page shows with similar details, then confirm that this is a new employee. See [Establishing an employee record](#establish-employee-record).

<a id="correct"></a>
## Correct employee details

Corrects an employee's identity, contact, job or employment details, without breaking the assignments they already have.

![Correcting employee details](screenshots/correct.png)

Choose the employee, change what is wrong, review and confirm. If someone else changed the record while you were editing, the page says so and keeps what you entered: reload and try again.

<a id="reviews"></a>
## Performance reviews

The performance discussions you have recorded.

![The performance reviews](screenshots/reviews.png)

Open one to read it. **Record performance discussion** on the overview records a new one.

<a id="review"></a>
## A performance review

One recorded discussion: who was assessed, who reviewed, the period, the summary, strengths and development actions.

![A performance review](screenshots/review.png)

<a id="discuss"></a>
## Record a performance discussion

Records a discussion against the right employee, with its follow-up actions. Nothing here asks for approval or acknowledgement.

![Recording a performance discussion](screenshots/discuss.png)

Choose the employee and the reviewer, read their earlier discussions, then enter the date, the period, the summary, strengths and development actions. See [Recording a performance discussion](#record-performance-discussion).

<a id="clients"></a>
## Clients

The clients your projects are for.

![The clients](screenshots/clients.png)

Open a client to see its projects. A new client is registered while preparing its first project.

<a id="client"></a>
## A client

One client and its projects.

![A client](screenshots/client.png)

<a id="projects"></a>
## Projects

The client projects to staff, with their planned dates.

![The projects](screenshots/projects.png)

Open a project to see its team. **Prepare client project** on the overview adds one.

<a id="project"></a>
## A project

One project: its client, its dates, and the people assigned to it.

![A project](screenshots/project.png)

**Assign employee +** proposes someone for the project. See [Assigning an employee to a project](#assign-employee-to-project).

<a id="prepare"></a>
## Prepare a client project

Registers a client project and its staffing period, ready for assignments.

![Preparing a client project](screenshots/prepare.png)

Choose the client, or register a new one, then enter the project's name, scope and planned dates, review and confirm. An existing project is shown rather than created twice. See [Preparing a client project](#prepare-client-project).

<a id="assign"></a>
## Assign an employee to a project

Proposes an employee for a project at a share of their time, for the employee, their manager and the client to agree.

![Assigning an employee to a project](screenshots/assign.png)

Choose the project and the employee, look at the employee's current commitments, enter the share of their time and the dates, review and submit. The request then goes to the employee and their manager.

<a id="requests"></a>
## Assignment requests

The assignment requests you take part in: as the coordinator who submitted them, the employee or manager who decides them, or the client contact who agrees their terms.

![Assignment requests](screenshots/requests.png)

Choose a request to see its terms, its status and its history. When it is your turn, approve or reject it, with a comment. The employee and the manager decide in either order; once both approve, the client contact agrees the rate and the start date, and the assignment is confirmed.

## Walkthroughs

<a id="coordinate-case-work"></a>
### Coordinating case work

1. Open **Cases** and choose a case, or **Create case** with a title and a description.
2. **Link record** for each record the case is about.
3. **Add task** for each piece of work, of type Task or Follow-up.
4. **Edit / Assign task** to make an employee or a client contact responsible, or leave the task unassigned for now.
5. Add comments as the work goes on; change a task's type when it turns out to be another kind of work.
6. **Complete task** when it is done. The case stays open for further tasks.

If a record is missing, of a kind a case may not link, or already linked, the link is refused and the case is kept as it was. A task always sits directly under a case.

<a id="establish-employee-record"></a>
### Establishing an employee record

1. On the overview, choose **Establish employee record**.
2. Enter the employee's name and employment details.
3. Look at the existing employees with similar details, to be sure this is a new person.
4. Confirm. The employee is ready for performance discussions and assignments.

<a id="correct-employee-details"></a>
### Correcting an employee's details

1. Open the employee and choose **Correct details →**, or choose **Correct employee details** on the overview and pick the employee.
2. Change what is wrong.
3. Review and confirm. The corrected record is shown; their assignments are unchanged.

<a id="record-performance-discussion"></a>
### Recording a performance discussion

1. On the overview, choose **Record performance discussion**, or open the employee and choose **Record discussion →**.
2. Choose the employee and the reviewer.
3. Read their earlier discussions, for context.
4. Enter the discussion's date, the period it covers, the summary, strengths and development actions.
5. Confirm. The discussion and its follow-up actions are shown.

<a id="prepare-client-project"></a>
### Preparing a client project

1. On the overview, choose **Prepare client project**.
2. Choose the client, or register a new one.
3. Check whether the project is already recorded.
4. Enter the project's name, scope and planned dates.
5. Confirm. The project is ready for staffing.

<a id="assign-employee-to-project"></a>
### Assigning an employee to a project

1. As the Project Coordinator, open the project and choose **Assign employee +**, or choose **Assign employee to project** on the overview.
2. Choose the employee, their manager and the client contact; enter the responsibility, the share of time, the dates and the rate. Submit.
3. The employee and their manager each open **Assignment requests** and approve or reject it, in either order; the employee may add comments.
4. Once both approve, the client contact approves the rate and the start date.
5. The assignment is confirmed, if the employee still has the time for it, and the project's team shows it. Everyone involved can read the request's history.
