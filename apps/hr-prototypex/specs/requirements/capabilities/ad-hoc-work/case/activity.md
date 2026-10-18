---
type: entity
title: Activity
---

# Activity

## Purpose

One piece of work owned by a case, optionally assigned to one Employee or ClientContact.

## Attributes

| Attribute | Type | Required | Description |
|---|---|---|---|
| id | uuid | Yes | Activity identity. |
| title | string | Yes | What needs doing. |
| description | text | No | Details of the requested work. |
| type | string | No | Optional classification, default Task; arbitrary meaningful text, with no automatic behavior. |
| status | enum | Yes | created or completed; initially created. |
| processedAt | datetime | No | System-recorded completion date and time, absent until completion. |

**Display label:** title

## Relationships

| Related | Role | Cardinality | Kind | Cascade | Description |
|---|---|---|---|---|---|
| [Case](case.md) | case | 1 | reference | delete: restrict; update: none | Activity belongs to Case. |
| [Employee](../../employee-records/employee/employee.md) | assignedEmployee | 0..1 | reference | delete: restrict; update: none | Activity assigned employee Employee. |
| [ClientContact](../../project-assignments/client/client-contact.md) | assignedContact | 0..1 | reference | delete: restrict; update: none | Activity assigned contact ClientContact. |

## Operations

- **Read** — List or view records.
- **Create** — Add a record.
- **Update** — Edit details; for an Activity this includes assignment and completion.

## States

- created — Work exists and is awaiting completion.
- completed — Work has been processed.

## Transitions

- Update may change created to completed. Completion is optional when editing or assigning.

## Rules

- **Activity lifecycle** — An activity starts created, may become completed once, and cannot reopen. The system records the completion date; later edits preserve it. Creation date and owning case cannot change.
- **Single activity assignee** — An activity has at most one assignee: either an Employee or a ClientContact; it may be unassigned.
- **Activity title** — An activity must have a nonblank title.

## Features

- optimistic-concurrency
- audit-trail: created, createdBy; no updated fields or history

## Notes

The system supplies createdAt (date created) and createdBy (user) through audit-trail. The demo identifies the selected role as the user; production user authentication is outside this prototype. Clients cannot edit these values.
