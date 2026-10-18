---
type: entity
title: ActivityComment
---

# ActivityComment

## Purpose

A dated, append-only comment by a user on an activity.

## Attributes

| Attribute | Type | Required | Description |
|---|---|---|---|
| id | uuid | Yes | Comment identity. |
| text | text | Yes | Nonblank comment text. |

**Display label:** text

## Relationships

| Related | Role | Cardinality | Kind | Cascade | Description |
|---|---|---|---|---|---|
| [Activity](activity.md) | activity | 1 | reference | delete: restrict; update: none | Activity comment belongs to Activity. |

## Operations

- **Read** — List or view records.
- **Create** — Add a record.

## Rules

- **Comment text** — A comment must contain nonblank text.

## Features

- immutable-record
- audit-trail: created, createdBy; no updated fields or history

## Notes

The system supplies createdAt (date created) and createdBy (user) through audit-trail. The demo identifies the selected role as the user; production user authentication is outside this prototype. Clients cannot edit these values.
