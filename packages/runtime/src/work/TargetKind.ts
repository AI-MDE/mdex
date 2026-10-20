/** What a target refers to (method/metamodel/feature.md, the target type). */
export const TargetKind = {
  /** A business record: its entity and key. */
  Record: "record",
  /** A design element: its kind and id, as the model names it. */
  Design: "design",
  /** A passage of the specs: a file and an anchor. */
  Artifact: "artifact",
  // An assignee may also be one of these, by id.
  /** A user (needs logins). */
  User: "user",
  /** Anyone holding a role. */
  Role: "role",
  /** An AI agent, a user of its own kind. */
  Agent: "agent",
} as const;

export type TargetKindValue = (typeof TargetKind)[keyof typeof TargetKind];

export const isTargetKind = (value: unknown): value is TargetKindValue => Object.values(TargetKind).includes(value as TargetKindValue);
