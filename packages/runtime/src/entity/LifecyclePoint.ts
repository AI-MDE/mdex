// An entity's lifecycle points (docs/portable-application-lifecycle.md).

/**
 * The lifecycle points a hook method or a handler can take part in (the contract's names), used as an
 * enum: `LifecyclePoint.BeforeCreate`. Each value is also the name of the Entity Class's hook method.
 * (An object, not a TypeScript `enum`: Node runs this code by stripping its types, and an `enum` is
 * not only a type.)
 */
export const LifecyclePoint = {
  BeforeQuery: "beforeQuery", AfterQuery: "afterQuery",
  BeforeCreate: "beforeCreate", AfterCreate: "afterCreate", BeforeUpdate: "beforeUpdate", AfterUpdate: "afterUpdate",
  BeforeTransition: "beforeTransition", AfterTransition: "afterTransition", BeforeDelete: "beforeDelete", AfterDelete: "afterDelete",
  Validate: "validate",
  BeforeCommit: "beforeCommit", AfterCommit: "afterCommit", AfterRollback: "afterRollback", AfterTransaction: "afterTransaction",
} as const;
export type LifecyclePoint = (typeof LifecyclePoint)[keyof typeof LifecyclePoint];
