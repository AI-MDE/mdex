---
type: proposal
title: Unified managed-item hierarchy — case work, comments, ad-hoc and process
status: superseded by case-work.md (2026-10-19), which carries these decisions as built; kept for its reasoning
original_date: 2026-10-19
date: 2026-10-19
---

# Unified managed-item hierarchy

> **Superseded.** The managed item became the `work-items` Feature's **WorkItem**, and this revision's decisions (one concept at every level, reclassification and moves keeping identity, typed assignments, comments apart and promoted into work) are in [case-work.md](case-work.md), which is current and describes what is built. Read that one; this is kept for its reasoning.

## Decision and purpose

Replace the rigid distinction among **Case**, **Activity**, **Task**, **Project**, **Request**, **Complaint**, and actionable **Comment** with one underlying **Managed Item** concept. These words are configurable *classifications and display terms*, not different runtime entity types or mandatory levels in a hierarchy. An item may exist on its own, contain other items, or be moved under a different item. Its classification may change **without changing its identity**. This revision supersedes the earlier assumption that the parent, once set, can never change, and that an item's type is effectively fixed.

The motivating example: a visitor posts a product comment; AI or a human recognizes a complaint; the same item is reclassified as a **Complaint**, assigned for follow-up, and may acquire children such as *Investigate*, *Contact customer*, and *Resolve*. If a recurring defect is discovered, that complaint may later be moved under a broader *Product Quality Investigation*. The original text, origin, authorship, and complete change history are retained. **Reclassification (what it is called) and reparenting (where it sits) are independent operations.**

This is a reusable runtime capability for application business records, design review notes, and agent-directed work. It is not a universal assertion that comments, projects and complaints have identical business meaning; they share a **management mechanism**, while business-specific rules and language remain configurable.

### Design principles

1. **One item table, unlimited logical levels.** All managed items share one common set of columns; `parent_id` is an optional self-reference. No mandatory Case → Activity → Task structure.
2. **Labels do not dictate structure.** `type`/classification can be Comment, Complaint, Case, Project, Task, Activity, Request, Issue or a business-defined term. Types do not determine hierarchy level.
3. **Properties can apply at any level.** Assignment, status, priority, deadlines, subject, scope and other details can be set on any item. No implicit inheritance of deadlines or assignments; aggregation and inheritance are explicit policies if required.
4. **Classify and move without copying.** Preserve the item's ID, content, linked subjects, child relationships and audit history. Changes in type need not move it; moves need not change its type.
5. **Promotion preserves provenance.** Origin, source channel, original classification, AI/human decisions, and links to the originating business object remain auditable.
6. **Semantic rules are application-specific.** The common model validates identity, security and acyclic hierarchy, not rigid assumptions about what a complaint or project must contain.
7. **One work list and one model.** Ad-hoc management and formal BPMN processes share the same managed items and APIs; process engine internals remain separate.

## 1. Conceptual model

```mermaid
erDiagram
  ManagedItem |o--o{ ManagedItem : "contains / parent of"
  ManagedItem }o--|| ItemType : "classified as"
  ManagedItem ||--o{ ItemLink : "concerns"
  ItemLink }o--|| Target : "refers to"
  ManagedItem }o--o| Assignee : "assigned to"
  ManagedItem ||--o{ ItemHistory : "changes"
```

**Managed Item** is an identifiable piece of information or business matter that may become actionable and may be broken into smaller undertakings. The *same physical record* can start as a comment, become a complaint, and later be treated as a case. An ordinary comment may remain unassigned and never acquire children. A project may have many descendants; none must be called tasks.

**Item Type** is an administrative vocabulary entry with stable `code`, display name, description and active flag. Changing an item's type is permitted by explicit authorization and any relevant business rule. Deactivating a type prevents new selections but does not invalidate historical items.

**Hierarchy** is a single optional parent relationship among items. A move/reparent operation is allowed after creation when authorized, including moving a previously rooted item beneath a new root or moving it between branches. The runtime rejects cycles and forbidden cross-context moves, handles concurrency, and records the old and new parent. Reparenting a whole subtree preserves descendants. A policy may restrict moves involving active BPMN-managed items.

**Links** express what an item concerns. Targets can be application records, design elements or artifacts; an item can concern several targets. The hierarchy is **not** used as a substitute for these contextual links. By default, links are local to the item; no automatic inheritance from parent.

**Assignment** is responsibility for an item. Initially the item may hold one assignee (user, role, business record or AI agent) and candidate users/roles as already designed. Responsibility can be placed on *any* level of the hierarchy, without automatically assigning all descendants. If multiple concurrent assignees or allocations are required, introduce a separate assignment relation later; do not force it into this initial version.

**Comments and discussion.** To fulfill the single-object direction, a comment that is independently identifiable and may be promoted is stored as a managed item classified `Comment`, optionally as a child of the item it discusses, and/or linked to its subject. Conversation threading is thus available without a mandatory second `Comment` business table. A lightweight append-only communication/audit log may still be used for system annotations; it must not be mistaken for the authoritative promotable comment. Existing standalone comments migrate to `Comment` items with original creator/time preserved. Immutable original text is retained in history even when a promoted item's title, description or classification changes.

### Shared attributes — one table

| Attribute | Meaning / policy |
|---|---|
| `id` | Stable identity across promotion, reclassification and moves. |
| `parent_id` | Optional self-reference; changeable by authorized `move`, never cyclic. |
| `type_code` | Configurable classification; changeable by `reclassify`. |
| `title`, `description` | Human-readable content; raw original submission retained in provenance/history. |
| `status` | Item's own state; default `created` / `completed`, optionally `cancelled` / `reopened` by policy. |
| `priority`, `due_at` | Optional; valid on any item, with no automatic propagation. |
| `assignee`, `candidates` | Optional responsibility/eligibility at any level. |
| `created_at`, `created_by`, `updated_at`, `completed_at` | Lifecycle and audit identifiers; `completed_at` replaces the ambiguous `processedAt`. |
| `origin`, `source_ref`, `original_type` | Provenance for website submissions, migrations, imported records and AI decisions. |
| `properties` | Optional application-defined additions, validated against application-specific rules. |
| `process`, `element`, `input`, `output` | Optional BPMN integration data, only when the item represents process-managed work. |

An application's logical model may refer to the common item as `WorkItem`, `CaseItem` or another alias; the document uses **ManagedItem** to avoid pretending every comment is already work. There is one canonical runtime storage table for the unified records. `ItemType`, `ItemLink` and history are supporting metadata/relationships, not separate Case/Activity/Task tables.

### Illustrative storage sketch — not a prescribed final schema

```sql
CREATE TABLE managed_item (
  id BIGSERIAL PRIMARY KEY,
  parent_id BIGINT REFERENCES managed_item(id),
  type_code TEXT NOT NULL,
  title TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  priority TEXT,
  due_at TIMESTAMPTZ,
  assignee_kind TEXT,
  assignee_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT,
  updated_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  origin TEXT,
  source_ref TEXT,
  original_type TEXT,
  properties JSONB NOT NULL DEFAULT '{}',
  process_ref TEXT,
  process_element TEXT,
  input JSONB,
  output JSONB
);
```

The other logical relationships (item–target links, type definitions, history and authorization) can use normal related tables. This proposal commits to **one managed-item table**, not literally one table for every surrounding concern. Target references across heterogeneous entity tables require application-level validation or a shared registry; ordinary foreign keys cannot enforce a polymorphic target directly.

## 2. Core operations

| Operation | Meaning |
|---|---|
| `create` | Add a root or child item of any permitted classification, optionally a `Comment`. |
| `get`, `list`, `tree`, `myItems` | Retrieve an item, its ancestors/descendants or work assigned to a principal. |
| `update` | Change editable content, status-independent properties, links or due date. |
| `reclassify` | Change `type_code` in place, retaining identity and recording actor, reason and original type. |
| `move` | Reparent, detach to root or consolidate into another hierarchy without a cycle. |
| `assign`, `unassign` | Set responsibility at the selected item level. |
| `link`, `unlink` | Associate or detach a Target, with authorization and traceability. |
| `complete`, `reopen`, `cancel` | Manage lifecycle; availability and descendants policy are configurable. |
| `history` | Review creation, content, type changes, moves, assignments and AI actions. |

**Promotion** is a business-language operation backed by `reclassify` plus optional `assign`, `move`, and `add children`, executed transactionally when a single action requires them. Promotion **is not a new row** and does not inherently mean moving upward in the hierarchy.

### Example: comment becomes complaint

1. A visitor submits product feedback. Create item `#250`, type `Comment`, `origin=website`, with the original text, source user/contact and link to the product.
2. An AI assessment flags it as a likely complaint. Depending on policy, it proposes or performs `reclassify(#250, Complaint)`; log who/what classified it, rationale and timestamp. A high-impact decision can require human confirmation.
3. Assign `#250` to Customer Support, set priority and response deadline as applicable, and add child items *Investigate*, *Contact Customer*, *Resolve*.
4. If a systemic product problem emerges, create *Product Quality Investigation #300* and `move(#250, parent=#300)`. All links, discussion and history remain with `#250`.
5. A mistaken classification can be corrected; audit shows the entire progression rather than losing the initial feedback.

### Lifecycle, authorization and hierarchy rules

- Acyclic hierarchy, valid accessible targets, valid active classifications for new assignments, no unauthorized edits or reparenting, and concurrency-safe moves are **runtime invariants**.
- `created` and `completed` remain the minimum lifecycle; reopening and cancellation are configurable. The earlier `created → completed, never back` rule is no longer universally required.
- **Parent completion does not automatically freeze or cancel every descendant.** Applications choose a policy: block completion while children are open, complete/close descendants, or allow independently open descendants. BPMN process items obey the process definition.
- Finishing all children does not automatically complete their parent unless a rule explicitly says so.
- Assigning a parent does not assign its children. A deadline on a parent is not automatically a deadline on each child. Inheritance or rollups, if useful, are separate explicit policies.
- Access to source comments, targets and promoted items must not become broader merely through reclassification or reparenting. Revalidate permissions on moves; protect sensitive originating information and record the decision.
- Changes of classification, parent, assignee and status are audited with actor, timestamp, prior/new values and reason. AI acts under its own identity and authorization.
- Items may be classified according to their purpose at any level. Type-specific rules narrow allowed operations but do not impose a fixed cross-application taxonomy.

## 3. Ad-hoc and process modes

**Ad-hoc mode:** users and agents create, classify, move, break down, discuss, assign and complete items organically. The same operations work for a website comment, a staff request, an investigation, a project or a review note. No hardcoded division between cases and activities.

**Process mode:** BPMN orchestration uses these same managed items for a process instance and its human tasks, with type, process definition/version, BPMN element, candidates, input and output. A process engine is **not** a second persistent work-item store. Its own tokens, timers, gateway state and locks remain separate adapter state in the application's database. Service tasks and gateways are not automatically managed items.

Process-managed items may have stricter restrictions on reclassification, reparenting, completion and reassignment, because changing their identity or position could break process-instance correlation. Rules come from the deployed process definition; an explicit engine-aware migration is required to change them safely. Whether ad-hoc children can be attached to active process items remains open.

**Transaction and event behavior:** complete the business change and corresponding item change in one database transaction. Record `Item Created`, `Item Reclassified`, `Item Moved`, `Item Assigned`, `Item Completed` and `Item Commented` through the outbox. After commit, the process manager advances through the application's API, with retries and idempotent event handling. This preserves the API-only process-manager boundary established in the process architecture.

## 4. Targets, principals and Workbench

A **Target** is a typed reference to a business record, design element or artifact/passage, as in the original design. `ItemLink` relates any item to zero or more targets, including the product referenced by a website comment or the design rule referenced by a Workbench note. Targets are validated and displayed according to the caller's access; deleted design elements are shown as historical/removed rather than blocking design evolution.

**Assignees** can be users, roles, linked business records (Employee, ClientContact), or AI agents. A business-record assignment is responsibility, not necessarily a login. `myItems` lists assignments at any level with ancestor context. Agent assignments invoke the runner after commit, using the same API and grants as human users, and report progress/results back on the item or through related comments.

**Workbench notes** can be represented by managed items classified `Comment`, `Issue`, `Review`, etc., linked to a model element or passage. An AI request becomes an assigned managed item; if a note turns into a concrete design change, the original item is reclassified instead of copied. If the Workbench chooses to retain lightweight immutable inline annotations, it must define a lossless promotion path and retain source provenance.

## 5. Method, requirements, design and runtime responsibilities

Preserve the original architecture principle: **defined once in the Method, selected in application requirements, compiled into the design, realized by the runtime**. The existing optional Feature name `case-work` may remain temporarily for compatibility; the public conceptual capability is **managed-item hierarchy**. Rename the Feature separately only with a deliberate compatibility/migration plan.

**Method feature:** defines the common item and hierarchy, classifications, target links, history, operations, audit events, invariants, and verification scenarios. It explains optional attachment of subject/scope/motivation, deadline/priority, classification and assignment to *any* item, without specifying a project/task depth.

**Application requirements:** specify where the capability is used, available vocabulary, allowed target types, eligible assignees, permissions, initial status policies, optional hierarchy depth, process bindings, and any specialized business rules. These are AI-elicited, application-specific choices, not universal business truth.

**Application design:** compiles the contributed common structure, extended rules, authorization, pages and events with version/provenance. No unseen runtime-injected business entities. A generated application may present different labels and views over the single underlying table.

**Runtime:** supplies the common persistence model, hierarchy traversal, reclassification/move operations, authorization, audit, target resolution, transactions/outbox, process facade and agent integration. Business-specific behavior belongs to the application's generated Entity Classes/rules; plain SQL/PostgreSQL remains viable and does not require a graph database.

### Example application configuration (illustrative)

```json
{
  "case-work": {
    "storage": "managed-item",
    "about": { "records": ["Employee", "Project", "ProjectAssignment", "PerformanceReview", "Product"], "design": [] },
    "workItems": { "maxDepth": null, "allowReparent": true, "allowReclassify": true },
    "classifications": { "initial": ["Comment", "Request", "Complaint", "Case", "Task", "Project"], "administeredBy": "administrator" },
    "assignees": { "users": true, "roles": true, "records": ["Employee", "ClientContact"], "agents": true },
    "lifecycle": { "statuses": ["created", "completed"], "completionWithOpenChildren": "block" },
    "comments": { "representation": "managed-item" }
  }
}
```

This example is a **proposal**; it changes the previous config shape and therefore requires a schema/update migration rather than being assumed compatible with an existing runtime.

## 6. Migration from the existing case/activity implementation

| Existing construct | Revised mapping |
|---|---|
| `Case` | ManagedItem with its former case classification (normally root). |
| `Activity` | ManagedItem, initially a child of the original case. |
| `ActivityComment` / standalone `Comment` | ManagedItem classified `Comment`, attached to or linked to the original subject; preserve author, time, and text. |
| `CaseObject` | ItemLink / Target, preserving the linked business record. |
| `Assignment` / assignee on a case or activity | Common assignee on the corresponding item; audit changes. |
| Case/activity-specific endpoints and UI | Shared item operations and configurable filtered views. |
| Workbench review notes and AI assist | Managed items/links; agent-directed items retain process and authorization context. |

Migration should preserve original IDs where possible, otherwise retain a stable legacy-ID mapping; preserve discussion order and authorship, access rules, open/closed state, attachments, and active BPMN correlation. **Do not remove the existing `CaseActivities.ts` or tables until migration and compatibility tests pass.**

## 7. Verification scenarios

1. Create a root `Case`, add children classified `Activity`, `Task` and `Comment`, and query its full subtree at arbitrary depth.
2. Reclassify `Comment #250` as `Complaint` and prove the ID, original content, creator, targets and history remain unchanged.
3. Move the complaint under an investigation; reject a cycle, forbidden cross-context move and concurrent conflicting move.
4. Assign responsibility and due date to a parent and a child independently; verify that no implicit inheritance occurs.
5. Check that a reclassified comment does not expose previously restricted text or linked records.
6. Complete a parent with open children under each configured completion policy; ensure BPMN-controlled items obey their process definition.
7. Process an item completion and corresponding business update atomically; verify outbox publication and retry-safe process continuation.
8. Convert historical HR case/activity/comment data and Workbench notes without losing identifiers or traceability.
9. Verify that an AI classification proposal can be approved, rejected or reversed according to enterprise policy.

## 8. Open design questions

1. Should *all* comments be ManagedItems, or should unpromotable lightweight notes remain as a separate event/log representation? **Proposed default: all user-facing actionable comments as items; lightweight technical logs separate.**
2. Does `type_code` allow multiple simultaneous classifications (e.g. `Complaint` and `Quality Issue`)? **Proposed first version: one primary type plus tags; review later.**
3. Is `parent_id` the only structural parent, with additional cross-cutting connections as links? **Proposed: yes; one tree membership, other associations through ItemLinks.**
4. Which states and reopen/cancel rules apply by type? What is the default policy for an open child when its parent completes?
5. When can an AI reclassify automatically versus request human confirmation? What are the audit and escalation thresholds?
6. How should access inheritance, visibility of descendants, and sensitive original comment content work on a move?
7. How do BPMN process items handle moves/reclassifications without corrupting engine correlation or running tasks?
8. Which extra properties deserve common columns versus validated application-specific `properties`?
9. Is multiple assignment or time-phased responsibility needed immediately, or can it remain a future extension?
10. Should rename from `case-work` to `managed-items` be a separate versioned Feature migration?

## 9. Proposed implementation order

1. Agree on the unified model and migration rules; document compatibility with `Process_Management_Architecture.md` and business events.
2. Update the Method Feature and its generated design/schema: unified item, flexible type, move/reclassify, audit/provenance, generic targets.
3. Implement shared ad-hoc operations, hierarchical UI, permission checks, events, and tests against the single item table.
4. Migrate HR Prototype's case, activity and comment data and remove its duplicate case/activity code after validation.
5. Move Workbench notes and AI-assisted work into the same abstraction.
6. Integrate process mode through the API boundary with explicit restrictions for live BPMN instances.

---

**Summary:** one adaptable managed-item hierarchy; one record identity across comment → complaint → case; classifications are labels, not tables or levels; responsibilities, deadlines and other properties may be attached wherever required; applications—not the universal model—decide the specific rules.
