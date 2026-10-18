// The handlers an entity's Features add at its lifecycle points
// (docs/runtime-application-architecture.md, "Features: hooks the entity is given at load").
import type { Context } from "./Context.ts";
import type { Handler } from "./types.ts";
import { LifecyclePoint } from "./LifecyclePoint.ts";

const POINTS: ReadonlySet<string> = new Set(Object.values(LifecyclePoint));

/**
 * One entity's handlers, by lifecycle point, in the order they were added: given at load (each
 * enabled Feature's `initHooks`), run by the base hook methods. It also remembers, per call (its
 * context), which points' handlers ran, so a hook override that does not call `super` is caught.
 */
export class LifecycleHandlers {
  readonly entity: string;
  readonly #handlers = new Map<LifecyclePoint, Handler[]>();
  // Per call, the points whose handlers ran: keyed by the call's context, so nothing about a call is
  // kept on the shared instance once the call is over.
  readonly #ran = new WeakMap<Context, Set<LifecyclePoint>>();

  constructor(entity: string) {
    this.entity = entity;
  }

  /** Adds a handler at a point; an unknown point is an error, at load. */
  add(point: LifecyclePoint, handler: Handler) {
    if (!POINTS.has(point)) throw new Error(`${this.entity}: no lifecycle point "${point}" (one of ${[...POINTS].join(", ")})`);
    this.#handlers.set(point, [...(this.#handlers.get(point) ?? []), handler]);
  }

  /** The handlers at a point, in order. */
  at(point: LifecyclePoint): readonly Handler[] {
    return this.#handlers.get(point) ?? [];
  }

  /** Runs the handlers at a point, in order, and notes that they ran for this call. */
  async fire(point: LifecyclePoint, subject: unknown, ctx: Context, ...rest: unknown[]) {
    for (const handler of this.at(point)) await handler(subject, ctx, ...rest);
    const ran = this.#ran.get(ctx) ?? new Set<LifecyclePoint>();
    this.#ran.set(ctx, ran.add(point));
  }

  /** After a hook method: its handlers ran for this call, or the override (of `className`) did not call `super`. */
  assertFired(point: LifecyclePoint, ctx: Context, className: string) {
    if (!this.#ran.get(ctx)?.delete(point)) {
      throw new Error(`${className}.${point} does not call super.${point}(…): the handlers of ${this.entity}'s Features did not run`);
    }
  }
}
