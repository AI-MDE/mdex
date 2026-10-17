# MDEX Runtime Lifecycle

Status: Draft for architectural review.

## Core decision
Use awaited methods on a base EntityClass for entity lifecycle interception. The engine invokes them automatically. Transaction hooks belong to the Application transaction coordinator, not to each entity. All mandatory checks remain engine-controlled.

## Query
Prepare query -> mandatory authorization -> EntityClass.beforeQuery -> store -> EntityClass.afterQuery. Mandatory filters cannot be removed by overrides. This applies to single reads, lists, reports and internal application lookups.

## Write
Begin/join transaction -> authorize -> build candidate -> EntityClass.beforeCreate/beforeUpdate -> validate final candidate (required fields, types, references, rules, Feature constraints) -> persist -> EntityClass.afterCreate/afterUpdate -> commit -> notifications. On failed validation or hook, roll back.

## Transaction
beforeTransaction (once before begin) -> begin -> one or multiple entity operations -> beforeCommit -> commit -> afterCommit -> afterTransaction. Failure -> rollback -> afterRollback -> afterTransaction. An afterCommit error cannot undo a commit. Nested savepoints should not re-fire outer hooks.

## Delete and transitions
Delete uses beforeDelete, referential/soft-delete checks, persistence, afterDelete. Transition uses beforeTransition, validation of final state, persistence, afterTransition.

## Current gaps
The current engine has Feature hooks beforeCreate, beforeUpdate, beforeDelete, beforeTransition; these are not yet EntityClass lifecycle methods. Required fields are checked in doCreate and on supplied doUpdate patch fields before Feature hooks. Public operations use store.transaction, but named beforeTransaction and afterTransaction hooks were not located in reviewed runtime source. List/get and direct Store reads must converge on one authorization-aware query path.

## Tests required
Conditional read by manager across all read paths; required fields after transformations; patch preserving omitted fields; hook ordering; multi-step rollback; post-commit semantics; JSON/PostgreSQL parity; independent npm installation.
