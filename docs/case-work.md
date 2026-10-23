---
type: proposal
title: Case work, ad-hoc and process
status: ad-hoc mode built: the Method's `work-items` Feature (0.3.146), its compilation into the design (0.3.147), the runtime (@ai-mde/runtime 0.7.0); HR-Prototypex on it (2026-10-20, its cases and tasks are work items); process mode built on branch `bpmn-integration` (2026-10-21, in review: @ai-mde/process-bpmn on BPMN Server; Process_Management_Architecture.md)
date: 2026-10-19
---

# Case work, ad-hoc and process

Work that gathers around a business situation (a project in trouble, a complaint, a review to follow up), or around the design itself (a rule to clarify, an operation to add), and is done by people or agents. The model is deliberately small and flexible: a few fixed concepts, configurable lists, and the application's own rules.

- **WorkItem**: anything that can be acted on, tracked or reclassified, at any level: a visitor's feedback, a request, a complaint, a situation, a task, a project. Work items form a **hierarchy** (a parent and children) of any depth. What a work item is called is its **type**, a classification; it is not its level, and it may change. Where it sits is its **parent**, and that may change too. Its identity never does: feedback that becomes a complaint, then moves under a quality investigation, is the same work item throughout, with its whole history.
- **Assignment**: who is involved in a work item, and how: any number, each of an **assignment type** (Responsible, Reviewer, Approver, Candidate, Watcher …).
- **Comment**: a remark in a discussion about a record, a design concept, or a work item. Immutable. A remark that turns out to need action is promoted into a work item, which keeps it as its origin.
- **Link**: what a work item is about: business records, design elements, spec passages.

**Configurable, and by whom.** An administrator maintains the **lists**: the work item types and the assignment types. What work of a type, or an assignment of a type, must do (what it may be about, what children it starts with, who may complete it, whether it may move or change type) is the **application's own rules**, developed by the AI from its requirements, keyed on those types' codes (§2). The runtime fixes only what every application needs: identity, a hierarchy without cycles, valid targets, authorization, and history.

The same model runs in two modes:

- **Ad-hoc:** people and agents create, classify, break down, move, assign, discuss and complete work items as the need arises.
- **Process:** a BPMN process creates and moves the children of a work item of a process type, under the formal rules of its definition ([Process Management](Process_Management_Architecture.md)).

Nothing in it belongs to one application, so it is defined once, in the Method, as the optional Feature `work-items`, which an application applies in its requirements and configures there (§6). The design compiles it into concrete entities, like the application's own; the runtime realizes their generic behaviour.

It is also what the Workbench's **notes** and **AI assist** already are, in a smaller form (§5). It replaces HR-Prototype's `ad-hoc-work` capability (four entity specs, an ERD, and `app/backend/CaseActivities.ts`) (§10).

## 1. The model

```mermaid
erDiagram
  WorkItem |o--o{ WorkItem : "parent of"
  WorkItem }o--|| WorkItemType : "classified as"
  WorkItem ||--o{ Link : "is about"
  WorkItem ||--o{ Assignment : "involves"
  Assignment }o--|| AssignmentType : "as"
  Assignment }o--|| Assignee : "of"
  Link }o--|| Target : "refers to"
  Comment }o--|| Target : "is about"
  Target {
    enum kind "record | design | artifact"
    string entity "record: the entity"
    string meta "design: the element's kind"
    string id "the record's key, or the element's id"
    string anchor "artifact: a passage, optional"
    string title "design and artifact: the title when attached, kept"
  }
```

**WorkItem**

| Attribute | | |
|---|---|---|
| `parent` | optional, a WorkItem | where it sits; changed only by `move` |
| `type` | required, a WorkItemType | what it is called; changed only by `reclassify` |
| `title` | required, not blank | |
| `description` | | |
| `status` | `open` → `completed` or `cancelled`; back to `open` by `reopen` | the lifecycle (§2) |
| `origin` | system | where it came from: `entered`, `website`, `workbench`, `comment` (with the comment's id), `process`, `import` |
| `originalType`, `originalText` | system, immutable | its type and its text as it first arrived, whatever later edits and reclassifications do |
| `createdAt`, `createdBy`, `completedAt` | system | |
| `process`, `element`, `input`, `output` | process work items: system | the definition and version it runs; the BPMN user task it stands for; the task's form data as given and as completed |

A work item needs no parent, no link and no assignment: it may be a situation in its own words. Its **root** is its topmost ancestor. An application that needs more on a work item (a priority, a due date) adds attributes by extending the concept in its requirements (§6), compiled like any attribute; there is no free-form property bag.

**WorkItemType** and **AssignmentType**: the lists, each entry with:

| Attribute | | |
|---|---|---|
| `code` | required, unique, never changes | how rules refer to it (`Feedback`, `Complaint`, `Task`, `Responsible`, `Approver`) |
| `title`, `description` | | as people see it |
| `active` | default true | an inactive entry is chosen for no new work; work already of it keeps it |
| `process` | WorkItemType only, optional | the process definition a work item of this type runs |

**Assignment**: one person, role, record or agent involved in a work item.

| Attribute | | |
|---|---|---|
| `workItem` | required; never changes | |
| `assignee` | required | a **user** (needs logins); a **role** (anyone holding it); a **business record** the application names (an Employee, a ClientContact: responsibility, not a login; with logins, the user linked to that record sees it as theirs); an **AI agent** (§5) |
| `type` | required, an AssignmentType | how the assignee is involved |
| `active` | default true | an assignment ends (`unassign`); it is never deleted, so who was involved, and when, stays known |
| `assignedBy`, `assignedAt`, `endedAt` | system | |

A BPMN task's candidate users and groups are assignments of type `Candidate`; claiming the task ends one and adds a `Responsible` one. Without logins (`AUTH_MODE=none`), the assignees are roles and records.

**Link**: one thing a work item is about; any number per work item, each target once.

| Attribute | | |
|---|---|---|
| `workItem`, `target` | required | |
| `name` | optional, unique per work item | what the link is to the work item: a process's business reference (`purchaseOrder`) |

Links are the work item's own: a child is not about what its parent links to, though the root's links are shown with it.

**Comment**: dated, by a user, immutable; about exactly one target: a record (a work item included), a design element, or a passage. This is the `comments` Feature (§3).

| Attribute | | |
|---|---|---|
| `about` | required, one target | |
| `text` | required, not blank | |
| `createdAt`, `createdBy` | system | |

**What is a work item, what is a comment?** Anything that arrives to be looked at, acted on or classified is a work item from the start: a visitor's feedback is a work item of type `Feedback`, unassigned and open, and becoming a complaint is a `reclassify`, not a copy. A remark in a conversation ("agreed with the client") is a comment. When a remark needs action after all, `promote` makes a work item whose `origin` is the comment, linked to what the comment is about; the comment stays in its thread, unchanged.

**History** is kept for every work item, assignment and link, whatever the application's audit settings: every change, with who, when, the values before and after, and the reason when one is given.

## 2. The two modes

### Ad-hoc

**Operations**, each authorized like any entity's (§6):

| | Operations |
|---|---|
| WorkItem | `create` (on its own, or as a child), `update`, `reclassify`, `move`, `complete`, `cancel`, `reopen`; `link`, `unlink`; `tree` (its descendants), `history` |
| Assignment | `assign` (an assignee, as a type), `unassign` |
| Comment | `add`, `promote` (into a work item) |
| WorkItemType, AssignmentType | add, edit, deactivate (never deleted once used): the administrator's |

**What the runtime fixes**, for every application:
- a work item keeps its identity through every change; its `originalType` and `originalText` never change;
- the hierarchy has no cycle, and stays within the application's depth (§6), the whole moved subtree counted;
- `move` needs the caller's grant on the work item, its old parent and its new parent; the cycle check reads the ancestors inside the move's transaction, so two concurrent moves cannot make a cycle (PostgreSQL's serializable transactions refuse one; the JSON store runs them one at a time);
- `reclassify` chooses an active type, and the work item must then satisfy the new type's rules, in the same transaction;
- a target exists when it is linked: a record that is there, of an entity the application allows; a design element in the loaded model, of a kind the application allows; a work item links a target once;
- an assignment's type is active when it is made, and its assignee one of the kinds the application allows;
- a work item and a comment have a title or text that is not blank (only spaces is blank);
- the lifecycle moves only by its transitions: `complete` and `cancel` from `open`, `reopen` back to it; `completedAt` is set by `complete`;
- a work item of a running process cannot be moved, reclassified or have its process assignments changed but by its process (§2, *Process*);
- nothing is deleted: a work item is cancelled; an assignment is ended; a link is unlinked (kept in history); a record an open work item links to is not deleted (restrict);
- moving or reclassifying never widens access: a work item, and its comments, are read by the same grants after the change as the caller has now.

**Nothing else is fixed.** Completing a parent does not complete, cancel or close its children; completing every child does not complete the parent; an assignment on a parent is not one on its children. Each of these, when an application wants it, is one of its rules.

**The application's rules**, developed by the AI like any other: in its requirements, as rules on the contributed concepts (§6), keyed on the codes of its types and assignment types; compiled into its design as conditions where a condition can say them, and into its Entity Classes where it cannot. For example:
- a `Complaint` links the product it is about, and has a `Responsible` assignment before it leaves triage;
- a new `Offboarding` work item starts with the children *Return equipment* and *Revoke access*;
- only a `Responsible` assignee completes a work item; an `Approver` must have approved first;
- a parent with open children cannot be completed (or: completing it cancels them);
- a `Feedback` may be reclassified only as `Complaint`, `Request` or `Question`;
- at most one active `Responsible` assignment per work item.

A rule names types by their `code`, which never changes. A type the rules name is in the application's initial lists (§6), so it is there from the start; the administrator may deactivate it, not delete it. With no rules, work items behave by the fixed rules above alone. (Administrator-configured rules, without the AI, are a separate concept for later.)

**AI classification.** An AI that judges a `Feedback` to be a complaint works as its own principal (§5): where the application's rules let it, it reclassifies; where they ask for a person, it adds a child work item of type `Proposal`, with an `Approver` assignment, whose completion as approved reclassifies the feedback. Either way the decision, its reason and who made it are in the history.

**Who sees what:**
- a **work item**, its links, assignments and history: by its own grants, as any record; each link's label by the caller's read grant on its target;
- a comment about a **record** (a work item included): reading follows that record's own read grant (only those who may see the record see its comments); writing needs that read and the role's grant to comment. The record's label is shown live, to a caller who may read it;
- a comment about a **design element**: the roles the application grants case work; the model is not secret to the application's own users.

**When a target goes away:** a record an open work item links to is not deleted (restrict); a record's comments go with it (under soft delete the record is kept, and so are they). A design element is never protected: a link or a comment about an element no longer in the model is kept, shown as *removed from the design* with the title it had when attached.

**"My work"**: my active assignments, to my user, a role I hold or a record that is me, each with its work item and that work item's root; filterable by work item type and assignment type. One query the runtime serves (`GET /work`).

### Process

**One data model, one list of work.** A BPMN process runs on the same work items, assignments, links and comments as ad-hoc work. A person sees one list of outstanding work, whatever created it, and completes it the same way. The process engine is not a second store of tasks: it is what creates and moves the children of a process work item ([Process Management](Process_Management_Architecture.md) is the engine's integration, on this model).

| BPMN | Case work |
|---|---|
| process instance | a **work item** of a process type, **with the instance's id** (one id for both, as a task's work item has its item's): the type binds the definition, and the work item keeps the version it started with (`process`); starting the process creates it (or attaches the process to one the user picks: a work item runs one process) |
| the instance's business references (`businessRefs`) | the work item's **links**, each with a `name` |
| user task | a **child** of the process work item: `type` the task's type (from the definition), `element` its BPMN id, the task's form input in `input` |
| a sub-process | a child work item of its own process type, whose children are its tasks |
| assignee, candidate users and groups | the task's assignments: `Responsible`, and `Candidate` (users, roles) |
| completing a user task | the task's `complete`, with its `output` |
| the engine's history | the work items' history and comments |
| the process ending | the process work item's `complete` |
| service task, events, gateways, timers | the engine's own, not work items: they call the application's operations and events |

- **Created by the engine, as itself.** The engine acts as a principal of its own (a machine user), through the same operations and authorization as a person.
- **Completed by people, as work items.** Completing a task is the work item's `complete`, through the same API and checks as an ad-hoc one; the business change it was for is made in the same transaction.
- **The engine advances after commit.** The completion records *Work Item Completed* in the outbox in that transaction; the process engine is subscribed to it ([business events](business-events.md)); after commit it advances the instance and creates the next tasks in transactions of their own. A failure to advance never undoes the completed work; it is retried, and a stuck instance shows on the process work item.
- **The engine's own state** (tokens, gateways, timers, locks) is its adapter's, in the application's store, keyed by the process work item.
- **The formal rules are the definition's:** who may complete (the `Candidate` and `Responsible` assignments), what the form requires, what happens next. While the process runs, its work items are not moved or reclassified, and its tasks' assignments change only as the definition allows. Whether people may add ad-hoc children to a process work item is open (§9).

## 3. The generic pieces it needs

**The Target type.** One attribute type, used by a link, a comment's `about`, and an assignee that is a record. Stored as columns, not as one JSON value: the kind, the entity or the design element's kind, the id (an artifact's anchor; a design element's or an artifact's title when attached). So checking it, labelling it, protecting it and finding everything about a thing are plain queries on both stores.

| Kind | Checked on write | Labelled | Protected | Opened |
|---|---|---|---|---|
| business record | the record exists; its entity is allowed | the record's business label, live, to a caller who may read it | its deletion is refused while an open work item links to it | the record's page, by its own read grant |
| design element | the element is in the loaded model; its kind is allowed | the element's title from the model; the title when attached once it is gone | never | the element in the Workbench, or `/meta/<kind>/<id>` |
| artifact | the file exists in the project | the file's title, and the passage | never | the file, at the passage (Workbench) |

**Design element ids** are the model's own names: `entity` (`ProjectAssignment`), `attribute` (`Employee.email`), `operation` (`Employee.assignSkill`), `rule` (`assignment-commitment`), `use-case` (`assign-employee-to-project`), `page` (`approvals`), `role` (`projectCoordinator`), `capability` (`project-assignments`), `feature` (`Employee.user-account`).

**The hierarchy.** A self-reference (`parent`) with what a hierarchy needs besides: no cycle (checked in the move's transaction), a depth limit, the root, the descendants (`tree`). On PostgreSQL, a recursive query; on the JSON store, a walk.

**Comments.** The optional Feature `comments`, which the catalog has and the runtime does not realize yet: an entity that applies it has commentable records (the work item applies it); case work adds the design elements of the kinds it allows. Immutable; read by what it is about.

**History**, always on for case work's entities: the store's history, with the values before and after and a reason.

**What the runtime and the Method must gain** for the fixed rules to be said in the design, not in code: a condition **`filled`** (present and not only spaces); rules over **another record** (the parent, the assignments) and over **who is calling**; the **Target** type and `unique` over its columns; the **hierarchy**. Until a condition can say them, they are the Feature's Entity Classes' code (§7), named as such in the Feature's definition. An application's rules are its own (§2).

### Storage sketch (illustrative)

```sql
CREATE TABLE wi_work_item (
  id uuid PRIMARY KEY, parent_id uuid REFERENCES wi_work_item(id), type_code text NOT NULL,
  title text NOT NULL, description text, status text NOT NULL DEFAULT 'open',
  origin text NOT NULL, origin_ref text, original_type text NOT NULL, original_text text,
  created_at timestamptz NOT NULL, created_by text NOT NULL, completed_at timestamptz,
  process_ref text, process_element text, input jsonb, output jsonb, version integer NOT NULL
);
CREATE TABLE wi_assignment (
  id uuid PRIMARY KEY, work_item_id uuid NOT NULL REFERENCES wi_work_item(id), type_code text NOT NULL,
  assignee_kind text NOT NULL, assignee_entity text, assignee_id text NOT NULL, active boolean NOT NULL,
  assigned_by text NOT NULL, assigned_at timestamptz NOT NULL, ended_at timestamptz
);
CREATE TABLE wi_link (
  id uuid PRIMARY KEY, work_item_id uuid NOT NULL REFERENCES wi_work_item(id), name text,
  target_kind text NOT NULL, target_entity text, target_meta text, target_id text NOT NULL, target_anchor text, target_title text,
  UNIQUE (work_item_id, target_kind, target_entity, target_meta, target_id, target_anchor)
);
-- wi_comment, wi_work_item_type, wi_assignment_type alike; history in the store's history table.
```

The tables are the design's, compiled from the Feature (§6), and the application's migrations create them like its own. A polymorphic target cannot be a database foreign key: the runtime checks it on write and protects it on delete.

## 4. Users

Users are built ([authentication.md](authentication.md)): a user is whoever logs in, linked by the `user-account` Feature to the records that are that person, holding its own roles and those records' roles; history, `createdBy`, assignments and comments name the user. Case work adds only:

- **"My work"** (§2): my active assignments;
- **assigning to a user** needs logins (`AUTH_MODE=local`); without them, roles and records are the assignees;
- **agents** are users of their own kind (§5), with roles, created by the application's seed or its administrator.

## 5. Workbench notes and AI assist

| Workbench today | Case work |
|---|---|
| a note on an entity or a use case, Open / Resolved | a work item of type `Note`, linking that design element, `open` / `completed`; promoted to an `Issue` or a `Change` by `reclassify` |
| its target; several targets planned | the work item's links: design elements or passages |
| discussion threads, planned | comments about the work item |
| tags, filtering, the inbox | `type`, the lists, "my work" |
| AI assist (`ai.js`: the `claude` CLI on a request) | a work item with an agent's assignment |

So the Workbench's notes become case work on the project's own store, and the Workbench drops its own notes service.

**Work assigned to an AI agent.** An agent is an assignee like a user, with an identity, roles, and a log of what it did:
- **Handing it over:** an assignment to an agent is stored like any change; after commit, the **agent runner** (the Workbench's `ai.js`, generalized into a runtime component) gives the agent the work: the work item, its links, its ancestors and their links, its assignments, and the comments so far.
- **Acting:** the agent works as its own principal, through the same API and authorization as a person: it may read what its roles allow, break the work down into children, reclassify where the rules allow, and change records only as its grants say.
- **Reporting back:** it adds its result as a comment about the work item, then either completes it or, by default, ends its assignment and assigns the person who handed it over as `Reviewer`. Whether an agent may complete work itself is the application's rule.
- **Failing:** an agent that fails or times out comments why and hands the work item back; nothing it did half-way is kept outside a transaction.

## 6. How an application uses it: requirements and design

Case work goes through the Method like everything else: **defined once in the Method, applied in the application's requirements, compiled into its design, realized by the runtime.** Nothing it contributes is added by the runtime at load, unseen by the requirements, the design and their checks, so the AI carries it forward like the application's own.

**In the Method** (§8): the `work-items` Feature's definition: its concepts (WorkItem, Assignment, Link, WorkItemType, AssignmentType; Comment from `comments`; the `target` type), their attributes, operations and the fixed rules (§1–§2); its business events (*Work Item Created*, *Work Item Reclassified*, *Work Item Moved*, *Work Item Completed*, *Work Item Cancelled*, *Work Item Reopened*, *Work Item Assigned*, *Work Item Unassigned*, *Comment Added*); its glossary; its parameters; its promises, which scenarios prove. Versioned with the Method, so `mde update` carries a change of it to every application.

**In the application's requirements**, the capability that coordinates the work says:
- that it applies case work, and why, with its choices:

```json
"work-items": {
  "about": { "records": ["Employee", "Client", "Project", "ProjectAssignment", "PerformanceReview", "ClientContact"], "design": [] },
  "workItems": { "maxDepth": null },
  "comments": { "records": ["WorkItem"], "design": [] },
  "assignees": { "users": true, "roles": true, "records": ["Employee", "ClientContact"], "agents": [] },
  "lists": { "administeredBy": "hrAdministrator" }
}
```

- its **initial lists**: its work item types and assignment types, in business terms. They are seeded, and the administrator maintains them from there;
- its **rules**, as rules on the contributed concepts, keyed on those codes (§2), which the AI compiles into conditions or Entity Class code like its other rules;
- its **extensions**: attributes it adds to WorkItem (a priority, a due date), compiled like any attribute;
- its own **use cases**, written against the Feature's concepts, whose actors and steps the Authorization is derived from;
- its **glossary** names, when it uses its own words ("Case" for a work item of a situation type).

**In the design**, the compilation expands the Feature into concrete entities in the capability's `design.json`, each realizing the Feature's definition (at its version) and the requirement that applied it, and marked as the Feature's (`"provider": { "feature": "work-items", "version": "<the Method's>" }`). Everything that reads the design sees them like the application's own entities: the checks, the Authorization (`authorization.json` covers them, or the model does not load), the migrations, the pages, the scenarios' coverage. A check reports an expansion older than the Method's.

## 7. In the runtime

**The code is the runtime's; the data is the application's.** Work items, assignments, links and comments are kept in the application's own store, next to its business records: one transaction for a work item's change and the business change it was for; targets protected in the same store; backed up, migrated, exported and authorized with the rest.

**Names.** The compiled entities are checked against the application's own at compile time; their tables are named apart (`wi_`).

The runtime realizes what is generic, bound to the design's entities by their `provider`:
- the **Target** type, the **hierarchy**, **history** always on;
- `reclassify`, `move`, `promote`, `tree`, the lifecycle transitions, `assign` and `unassign`, with the fixed rules of §2;
- the **`comments` Feature**;
- the Feature's **Entity Classes**, on the base `EntityClass`: the application's own rules are in its own Entity Classes, extending these, as the AI writes them;
- **"my work"** (`GET /work`);
- **`/meta`**: each design element by kind and id; until then, `GET /model`;
- the business events the design declares for case work, recorded like any application's ([business-events.md](business-events.md));
- process mode, later: the process-management facade calls the same operations over the API;
- the **agent runner**.

## 8. The Method

- **The `work-items` Feature**, with its definition as §6 says: concepts, fixed rules, operations, events, glossary, parameters (`about`, `workItems`, `comments`, `assignees`, `lists`) and promises; its realization by the runtime; its verification.
- **The rule for a Feature that contributes concepts:** defined in the Method; applied in the requirements, with their choices and their own rules and extensions; compiled into the design, realizing the Feature's definition and the requirement that applied it; nothing added at run time. The same rule covers `comments`, `audit-trail` and `optimistic-concurrency`, and the business events a Feature records.
- **Extending a contributed concept** in the requirements: a rule, an attribute or a glossary name added to WorkItem without redefining it.
- **The Target** and **a hierarchy** (a self-reference: no cycle, a depth, the root, the descendants) in the metamodel.
- **The `comments` Feature**: its realization.
- **The conditions** case work needs (§3).
- **Agents** as users of their own kind.
- A check for `mde verify`: a `code` rule whose logic a condition could say, and a rule method that sets values on the record, are findings.

## 9. Open

1. **Ad-hoc children of a process work item:** allowed, or not?
2. ~~**Several types at once**~~ Decided: one type per work item, tags for more.
3. ~~**Visibility down the tree**~~ Decided: each work item follows its own grants; reading a parent shows no child the caller may not read.
4. **Time-phased assignments** (from, to; a share of someone's time): later, on Assignment, if needed.
5. **Notifications:** an assignment is the first case, a consumer of *Work Item Assigned*: tell the assignee.
6. **Pages:** generated from the compiled entities, or a page set the runtime provides (my work, a work item with its tree, a record's comments)?
7. **Agents classifying:** which reclassifications an agent may make itself, and which go through a `Proposal`: the application's rules, or a default in the Feature?
8. **Design element targets across versions:** does a target also record the design's version, so work about "the rule as it was" can show it?
9. **Work from a finding:** should `mde verify`'s findings open work items linking the design elements they name?
10. ~~**Deleting a record with comments**~~ Decided: its comments are deleted with it, in the same transaction.
11. **Administrator-configured rules** (later): behaviour an administrator sets per type without the AI.
12. ~~**The Feature's name**~~ Decided: `work-items` ([work-items.md](https://github.com/AI-MDE/mde/blob/main/method/optional-features/collaboration/work-items.md); `case-work` its alias). "Case work" stays this paper's name.

## 10. Order of work

1. ✅ **The Method's definition** (0.3.146): the `work-items` and `comments` Features, the lists, the Target type, the hierarchy, the rule for Features that contribute concepts, extending a contributed concept, the conditions of §3.
2. ✅ **The compilation** (0.3.147; MDE tools 0.3.216): the design expands an applied Feature into its entities, with `provider`, `realizes` and the Feature's version; the checks.
3. ✅ **The runtime's generic pieces, ad-hoc mode** (@ai-mde/runtime 0.7.0, `src/work/`): the Target type (as columns on PostgreSQL), the hierarchy, history, the operations of §2, the `comments` Feature, the Feature's Entity Classes (bound by `provider`; an application's own extends them), "my work" (`GET /work`), case work's business events; proven on a compiled fixture (`test/fixtures/work-items/design.json`, `test/work-items.test.js`). Not yet: the agent runner, the process facade, a design-element title for pages and roles (not in the loaded model), an artifact's existence check.
4. ✅ **HR-Prototype onto it** (2026-10-20): its `ad-hoc-work` requirements apply the Feature, with HR's choices, initial lists and rules; *Coordinate case work* is kept, written against the Feature's concepts; its records move (a Case becomes a work item with no parent, an Activity its child, its assignee an assignment of type `Responsible`; a CaseObject a link; an ActivityComment a comment about its work item; ids kept); `CaseActivities.ts` and HR's tables go only once the moved records and HR's tests pass.
5. **The Workbench's notes onto case work**, then **AI assist as the agent runner**.
6. **Process mode**, with the process-management work.

### Scenarios that prove it

1. A work item with children and grandchildren; its `tree` at any depth.
2. `Feedback` reclassified as `Complaint`: same id, same `originalType` and `originalText`, links and history kept; the new type's rules checked.
3. A complaint moved under an investigation; a cycle refused; two concurrent moves that would make one, one refused; a move beyond the depth refused.
4. Two assignments of different types on one work item, and one on its parent: none implied on the children; an ended assignment kept.
5. A comment promoted: a work item with the comment as its origin; the comment unchanged in its thread.
6. A reclassification or a move does not let anyone read what they could not before.
7. A process work item cannot be moved or reclassified while its process runs.
8. HR's cases, activities and comments moved, with their ids, authors and times.
