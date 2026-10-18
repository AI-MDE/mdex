---
type: entity
title: CaseObject
---

# CaseObject

## Purpose

An immutable reference from a case to one existing business object; the same case can reference multiple objects.

## Attributes

| Attribute | Type | Required | Description |
|---|---|---|---|
| id | uuid | Yes | Reference identity. |
| objectType | enum | Yes | Employee, Client, Project, ProjectAssignment, PerformanceReview, or ClientContact. |
| objectId | uuid | Yes | Identity of the related business object; never shown as a display label. |

**Display label:** objectType

## Relationships

| Related | Role | Cardinality | Kind | Cascade | Description |
|---|---|---|---|---|---|
| [Case](case.md) | case | 1 | reference | delete: restrict; update: none | Case object belongs to Case. |

## Operations

- **Read** — List or view records.
- **Create** — Add a record.

## Rules

- **Existing case object** — The object type must be supported and the referenced object must exist.
- **Distinct case object** — A case may reference the same object only once.

## Features

- immutable-record
