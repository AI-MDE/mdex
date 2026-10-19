---
type: proposal
title: Case work, ad-hoc and process
status: draft, for discussion
date: 2026-10-18
---

# Case work, ad-hoc and process

Work that gathers around a business situation (a project in trouble, a review to follow up, a client request), or around the design itself (a rule to clarify, an operation to add), and is done by people or agents: a **case**, the business records it is about, the **activities** that make up the work, who each is assigned to, and the discussion. The same model runs in two modes:

- **Ad-hoc:** people add, assign and complete activities as the need arises, under minimal rules.
- **Process:** a BPMN process creates and moves the activities, under the formal rules of its definition ([Process Management](Process_Management_Architecture.md)).

Nothing in it belongs to one application, so it is a **runtime component**, which an application enables with a Feature and configures: what a case may be about (which entities' records, and which kinds of design element), and who may be assigned. It needs a reference to *any* business record or design element, which the runtime does not have yet, and **users**, which it now has ([authentication.md](authentication.md)).

It is also what the Workbench's **notes** (annotations) and **AI assist** already are, in a smaller form (§5): a note on a spec is a case linked to a passage, its thread is the comments, and asking the AI to do something is an activity assigned to an **AI agent**. One model serves an application's work, the Workbench's review notes, and work handed to an agent.

It replaces HR-Prototype's `ad-hoc-work` capability (four entity specs, an ERD, and the code in `app/backend/CaseActivities.ts`) with one Feature in its design.

## 1. The model

```mermaid
erDiagram
  Case ||--o{ CaseLink : "is about"
  Case ||--o{ Activity : "is done by"
  Case ||--o{ Comment : discussion
  Activity ||--o{ Comment : discussion
  CaseLink }o--o| BusinessRecord : "refers to (any allowed entity)"
  CaseLink }o--o| DesignElement : "refers to (a model element, /meta)"
  CaseLink }o--o| Artifact : "refers to (a spec file, a passage; Workbench)"
  Case }o--o| Assignee : "assigned to"
  Activity }o--o| Assignee : "assigned to"
  CaseLink {
    ref case "the case"
    enum kind "record | design | artifact: exactly one target"
    json target "{entity,id} | {meta,id} | {artifact,anchor}"
    string title "the target's label when linked, kept"
  }
  DesignElement {
    enum meta "entity | attribute | operation | rule | use-case | page | role | capability | feature"
    string id "the model's name: Employee.assignSkill, assignment-commitment"
    string title "from the loaded model"
  }
  BusinessRecord {
    string entity "an allowed entity"
    string id "the record's key"
  }
  Artifact {
    string artifact "a spec file"
    string anchor "a passage, optional"
  }
```

**Case**: the root.

| Attribute | | |
|---|---|---|
| `title` | required | what the situation is |
| `description` | | why the work is coordinated |
| `type` | required | the mode: `ad-hoc`, or the process definition that runs it (`process:<id>`) |
| `status` | `created` → `completed` | completed by a person (ad-hoc) or by its process ending |
| `assignee` | an Assignee, optional | who is responsible for the case |
| `createdAt`, `createdBy` | system | audit-trail |
| `processedAt` | system | when it was completed |

**CaseLink**: one thing the case is about; any number per case, each target once. Immutable. Its target is one of three kinds (§3):

| Attribute | | |
|---|---|---|
| `case` | the case | |
| `target` | a **link target** (§3), exactly one of: | |
| | a **business record** | an Employee, a Project, a ProjectAssignment, a PerformanceReview … as the application allows |
| | a **design element** | a concept of the application's model, as `/meta` serves it: an entity, an attribute, an operation, a rule, a use case, a page, a role, a capability, a Feature applied |
| | an **artifact** | a spec file, and optionally a passage of it (the Workbench's notes) |

**DesignElement** is not stored by case work: it is an element of the loaded model, named by its kind and id. A case about a design concept is how a question, a change request, a decision or a defect about the design itself is worked: "clarify `assignment-commitment` for part-time staff", "add `assignSkill` to Employee", "the Approvals page misses the client's comment".

**Activity**: one piece of the work.

| Attribute | | |
|---|---|---|
| `case` | the case; never changes | |
| `title` | required | what needs doing |
| `description` | | details |
| `type` | | ad-hoc: free text (default `Task`); process: the BPMN user task it stands for |
| `status` | `created` → `completed`, never back | |
| `assignee` | an Assignee, optional | |
| `createdAt`, `createdBy`, `processedAt` | system | `processedAt` is set when it is completed, once |

**Comment**: dated, by a user, immutable; on a case or on an activity. This is the `comments` Feature (§3), not an entity of its own design.

**Assignee**: who the work is assigned to, one of:
- a **user** (§4);
- a **role**: anyone holding it may take it (a BPMN candidate group);
- a **business record** the application names: an Employee, a ClientContact. A record is not a user: assigning to one records responsibility, not a login;
- an **AI agent**: the work is handed to an agent, which does it and reports back (§5).

## 2. The two modes

### Ad-hoc

The runtime's own operations, with minimal rules:

| | Operations |
|---|---|
| Case | create, update, assign, complete; link a record, a design element or an artifact |
| Activity | add, view, edit, assign, complete |
| Comment | add (on a case or an activity) |

The rules, all in the design, none in code:
- a case, an activity and a comment have a nonblank title or text;
- a case links a record once, and only a record that exists, of an entity the application allows;
- an activity belongs to one case, for good;
- `complete` is a transition: `created` → `completed` once, never back; it records `processedAt`;
- an assignee is one of the kinds the application allows.

Completing every activity does not complete the case: people do (ad-hoc), or its process does.

### Process

A case whose `type` is a process definition is run by the BPMN engine through the runtime's API, never by reaching into the application:
- creating the case starts its process;
- each user task the process reaches is an **Activity** of the case: the engine creates it (`type` the task, `assignee` the task's user, candidate role or record); people see it, comment on it and complete it like any other; completing it advances the process. One task model and one inbox, which is the process design's rule ("no parallel activity table");
- the process ending completes the case;
- the formal rules are the definition's (gateways, forms, who may complete). Whether people may still add ad-hoc activities to a process case is open (§9).

## 3. The generic pieces it needs

**A business-record reference.** A reference type that may point at a record of *any* entity (or of a listed set): `{ "entity": "Project", "id": "…" }`. The runtime knows every entity from the model, so it can:
- check, on write, that the record exists and its entity is allowed;
- label it, by the record's own business label ("Apollo Rollout"), never the id;
- protect it: deleting a record a case links to is refused (restrict), as for any reference;
- authorize opening it by the record's own read grant, as now.

It replaces `objectType` + `objectId` and the code that checks them, and it is what the process design lists as open ("typed business-object references").

**Comments.** The optional Feature `comments`, which the catalog has and the runtime does not realize yet: on any entity that applies it, a dated, immutable thread, each comment by a user. The case and the activity apply it.

**Assignee.** A reference of four kinds (user, role, record, agent), with the record kinds and the agents configured per application.

**A link target.** What a case links to, one of three kinds, each written as one small object:

| Kind | Written | Checked on write | Labelled | Opened |
|---|---|---|---|---|
| business record | `{ "entity": "Project", "id": "…" }` | the record exists; its entity is allowed | the record's business label ("Apollo Rollout") | the record's page, by its own read grant |
| design element | `{ "meta": "rule", "id": "assignment-commitment" }` | the element is in the loaded model; its kind is allowed | the element's title from the model ("Assignment commitment"), with its kind | the element in the Workbench's design views, or `/meta/<kind>/<id>` |
| artifact | `{ "artifact": "specs/requirements/…/employee.md", "anchor": "…" }` | the file exists in the project | the file's title, and the passage | the file, at the passage (Workbench) |

**Design element ids** are the model's own names, so they mean the same in the design, the runtime and the Workbench:

| `meta` | `id` | Example |
|---|---|---|
| `entity` | the entity's name | `ProjectAssignment` |
| `attribute` | `<Entity>.<attribute>` | `Employee.email` |
| `operation` | `<Entity>.<operation>` | `Employee.assignSkill` |
| `rule` | the rule's id | `assignment-commitment` |
| `use-case` | the use case's id | `assign-employee-to-project` |
| `page` | the page's id | `approvals` |
| `role` | the role's id | `projectCoordinator` |
| `capability` | the capability's id | `project-assignments` |
| `feature` | `<Entity>.<feature id>`, or the application's `<feature id>` | `Employee.user-account` |

- **Not protected like a record.** A design element lives in the design, not in the store, so a design change cannot be refused by the store. A link whose element is no longer in the model is kept, shown as *removed from the design* with its last known title (kept on the link when it is made), so the case still reads; the Workbench offers to relink it, for example to a renamed rule.
- **Authorized by the case,** not by the element: the model is not secret to the application's own users, and reading `/meta` needs no record grant.
- **Which kinds an application allows** is its configuration (§6); an application's own users may be limited to records, while the Workbench and its agents link design elements and artifacts.

## 4. Users

A user is whoever logs in and acts. Today there is no such thing: the caller names a role (`x-role`), and history records "the role" as the actor. Assigning work to a user, an inbox of "my work", and comments "by a user" all need real users. Proposed, as a runtime component:

- **`User`**: an id, a name, an email (for notifications later), the roles held, and optionally the business record that is this person (the Employee who logs in). Kept by the runtime, in the application's store.
- **Where users come from:** in development, the seed's `$users` (runtime paper, decision 2: demo users with the development password); in production, the identity provider, with users created or updated at login.
- **The principal is the user.** The `Authenticator` turns a login into the user; `ctx.principal` is `{ id, name, roles }` of that user; history, `createdBy` and comments name the user, not a role.
- **"My work"**: the activities and cases assigned to me, to a role I hold, or to the business record that is me.
- **Managing them:** a small admin page (list, add, roles, link to a record) for an administrator role; nothing more in the first step.

This is a prerequisite of case work, and of the runtime paper's step 2 (`Authenticator`); it is worth designing once, for both.

## 5. Workbench notes and AI assist

The Workbench already has a smaller version of this model:

| Workbench today | Case work |
|---|---|
| a note on an entity or a use case, Open / Resolved | a case (or an activity), `created` / `completed` |
| its target; several targets planned | the case's links, to artifacts (a spec, a passage of it) |
| discussion threads, planned | comments |
| tags, filtering, the inbox | `type`, the lists, "my work" |
| AI assist (`ai.js`: the `claude` CLI on a request) | an activity assigned to an agent |

So the Workbench's notes become case work on the project's own store (the project is the application whose records are its specs), and the Workbench drops its own notes service. Its planned threads and multiple targets come with the model; reopening, which notes allow and activities do not, is a choice of the mode (§9).

**Work assigned to an AI agent.** An agent is an assignee like a user, with an identity, roles, and a log of what it did:
- **Handing it over:** assigning an activity to an agent is stored like any change; after commit (`afterCommit`), the **agent runner** (the Workbench's `ai.js`, generalized into a runtime component) gives the agent the work: the activity, its case, what the case links to (the records or the passages), and the comments so far.
- **Acting:** the agent works as its own principal, through the same API and authorization as a person: it may read what its roles allow, and propose or make changes only as its grants say.
- **Reporting back:** it adds its result as a comment (and, for the Workbench, the changes it proposes to the linked artifacts), then either completes the activity or, by default, assigns it back to the person who handed it over, for review. Whether an agent may complete work itself is the application's choice per agent (§9).
- **Failing:** an agent that fails or times out comments why and hands the activity back; nothing it did half-way is kept outside a transaction.

## 6. How an application uses it

Its design enables the Feature and configures it; it writes no entity specs and no code:

```json
"features": {
  "case-work": {
    "links": {
      "records": ["Employee", "Client", "Project", "ProjectAssignment", "PerformanceReview", "ClientContact"],
      "design": ["entity", "operation", "rule", "use-case", "page"]
    },
    "assignees": { "users": true, "roles": true, "records": ["Employee", "ClientContact"], "agents": ["assistant"] },
    "roles": ["hrAdministrator", "peopleManager", "projectCoordinator"]
  }
}
```

- The meta component expands it into the model: `Case`, `CaseLink`, `Activity` and their comments, with their attributes, operations, rules and transitions, as a Feature adds attributes today. Everything that reads the model (the Workbench, the pages, the authorization, the scenarios' coverage) sees them like the application's own.
- `roles` grants the operations to those roles (or a use case of the application's names them, as for any entity).
- The application's requirements say only that it uses case work, why, and the configuration's choices.

## 7. In the runtime

**The code is the runtime's; the data is the application's.** Cases, links, activities, comments and users are kept in the application's own store (its JSON file, or its PostgreSQL database), next to its business records:
- one transaction: completing an activity together with the business change it was for, or linking a record, is stored or undone as one;
- a link is protected in the same store: deleting a record a case links to is refused inside that delete's transaction;
- it is the application's data: backed up, migrated, exported and authorized with the rest. (The process design decides the same for the engine's tasks: the application's database.)

Its tables come from the entities the Feature contributes, so the application's migrations create them like its own. They are named apart from the application's (a `case_work` schema in PostgreSQL, or a `cw_` prefix), so they never collide with an entity the application calls `Case` or `Activity`.

- A component, `CaseWork`, registered in the container, with the entity definitions it contributes and their **Entity Classes**, written as classes on the base `EntityClass` (one per file): the `Complete` transition's `beforeTransition` hook stamps `processedAt`; the business-record reference is checked in `validate`. No rule is code that the design can state.
- The reference type and the `comments` Feature are the runtime's, usable by any entity, with or without case work. The link target checks a design element against the loaded model (the meta component), labels it by the model's title, and records that title on the link, so a link outlives a design change.
- **`/meta`** serves each design element by kind and id (`/meta/rule/assignment-commitment`), as the runtime paper proposes for the model; until then, the element is found in `GET /model`.
- The `User` component and the `Authenticator` (§4).
- Process mode, later: the process-management facade calls the same operations over the API.
- The **agent runner**: the Workbench's AI assist as a component; it takes activities assigned to an agent after commit, runs the agent as its own principal, and records its result.

## 8. The Method

- The Feature `case-work` in the optional-feature catalog: what it guarantees, its configuration, its verification (the scenarios from §2's rules, in the generic steps).
- The **business-record reference** and the **link target** (record, design element, artifact) as attribute types in the metamodel (design and requirements): how each is written, checked, labelled and protected; the design element kinds and their ids.
- The `comments` Feature: its realization.
- **Users** as a concept: what a user is, its link to a business record, where users come from; Authorization grants roles, and users hold roles. **Agents** as users of their own kind: their roles, what they may do, and whether they may complete work.
- A check for `mde verify`: a `code` rule whose logic a condition or `unique` could say, and a rule method that sets values on the record, are findings (both are in HR-Prototype's current code).

## 9. Open

1. **Ad-hoc activities in a process case:** allowed (a person adds work the process did not foresee) or not?
2. **Case status:** only `created` / `completed`, or also cancelled?
3. **Reassignment history:** is the current assignee enough, or is each assignment kept (who assigned whom, when)?
4. **Notifications:** assigning work to a user is the first case for the event notifications of the runtime paper (§12): tell the assignee.
5. **Pages:** the application's generated pages from the contributed entities (as now), or a page set the runtime provides (case list, case, my work)?
6. **Agents completing work:** may an agent complete an activity itself, or does a person always review (the default proposed)? Per agent, per activity type?
7. **Reopening:** Workbench notes reopen; activities do not. A setting of the mode, or two kinds of work item?
8. **Which agents:** the `claude` CLI the Workbench runs today; others (a model API, another tool) behind the same runner?
9. **Design element links across versions:** is the element's id enough, or does a link also record the design's version (the Method's, or a commit), so a case about "the rule as it was" can show that version?
10. **A case from a finding:** should `mde verify`'s findings and an audit's open items open cases linked to the design elements they name, so the design's open work is case work too?

## 10. Order of work

1. **Users and the Authenticator** (§4), with the runtime paper's step 2.
2. **The business-record reference and the `comments` Feature** in the runtime and the Method.
3. **The `CaseWork` component, ad-hoc mode**, and the `case-work` Feature in the Method.
4. **HR-Prototype onto it** (the app agent): remove the `ad-hoc-work` capability's entities, ERD and `CaseActivities.ts`; enable the Feature with HR's configuration; keep its use case, written against the contributed entities.
5. **The Workbench's notes onto case work**, linked to artifacts; then **AI assist as the agent runner**, so work is assigned to an agent like to a person.
6. **Process mode**, with the process-management work.
