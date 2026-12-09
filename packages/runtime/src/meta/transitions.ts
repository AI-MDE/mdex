// An entity's transitions, by the operation that makes them. Shared by the model loader (the design's
// `states.transitions`) and the Markdown requirement reader (an entity's `## Transitions`).
import type { ModelField } from "./model-types.ts";

/** One designed move: the operation, the state (or states) it leaves, the state it reaches. */
export type DesignedTransition = { operation: string; from: string | string[]; to: string };

/**
 * The transitions, by name. An operation that reaches one state is named by the operation
 * (`approve`). One that reaches several states gives a transition per target, named by the operation
 * and the target (`update` to Confirmed and to Cancelled: `updateConfirmed`, `updateCancelled`),
 * however many targets and in whatever order they are listed. Each transition keeps the `operation`
 * that makes it, and its `from` is every state the design moves from to that target.
 */
export function transitionsOf(list: DesignedTransition[]): Record<string, ModelField> {
  const byOperation = new Map<string, Map<string, string[]>>();
  for (const t of list) {
    const targets = byOperation.get(t.operation) ?? byOperation.set(t.operation, new Map()).get(t.operation)!;
    const from = targets.get(t.to) ?? targets.set(t.to, []).get(t.to)!;
    for (const state of Array.isArray(t.from) ? t.from : [t.from]) if (!from.includes(state)) from.push(state);
  }
  const transitions: Record<string, ModelField> = {};
  for (const [operation, targets] of byOperation) {
    for (const [to, from] of targets) {
      // The target as the name's second part: its letters and digits, the first a capital.
      const part = String(to).replace(/\W/g, "");
      const name = targets.size === 1 ? operation : operation + part.charAt(0).toUpperCase() + part.slice(1);
      transitions[name] = { from, to, operation };
    }
  }
  return transitions;
}
