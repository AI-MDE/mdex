---
type: entity
title: Case
---

# Case

## Purpose

A named context that groups activities and references any number of existing business objects.

## Attributes

| Attribute | Type | Required | Description |
|---|---|---|---|
| id | uuid | Yes | Case identity. |
| title | string | Yes | Recognizable name of the case. |
| description | text | No | Reason for coordinating this work. |

**Display label:** title

## Relationships

| Related | Role | Cardinality | Kind | Cascade | Description |
|---|---|---|---|---|---|

## Operations

- **Read** — List or view records.
- **Create** — Add a record.
- **Update** — Edit details; for an Activity this includes assignment and completion.

## Rules

- **Case title** — A case must have a nonblank title.

## Features

- optimistic-concurrency
- audit-trail: created, createdBy; no updated fields or history

## Notes

The system supplies createdAt (date created) and createdBy (user) through audit-trail. The demo identifies the selected role as the user; production user authentication is outside this prototype. Clients cannot edit these values.

## Levels

Simple: Case owns CaseObject references and Activities; each Activity owns its ActivityComments. No process definition, sequencing, case closure, notification delivery or approval execution is implied. Cases are shared between the three demonstration roles; original business-record permissions still apply to opening related records.
