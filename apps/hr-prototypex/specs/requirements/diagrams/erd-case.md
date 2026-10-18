---
type: diagram
title: Case and activities
---

# Case and activities

```mermaid
erDiagram
 Case ||--o{ CaseObject : references
 Case ||--o{ Activity : owns
 Activity ||--o{ ActivityComment : discussion
 Employee o|--o{ Activity : assigned
 ClientContact o|--o{ Activity : assigned
```

CaseObject identifies an existing Employee, Client, Project, ProjectAssignment, PerformanceReview or ClientContact by objectType and objectId, without copying business data. Each activity has at most one assignee across the two kinds.
