import type { EntityDefinition } from "../meta/model-types.ts";
import type { Context } from "./Context.ts";
import type { Rec } from "./types.ts";
import type { EntityHost } from "./EntityHost.ts";
import { EntityClass } from "./EntityClass.ts";

/**
 * An Entity Class given as a module of functions (the older form): each function is a `code`
 * rule's or an operation's method, called `(record, input, context)`, with the context's reads.
 */
export class FunctionModuleEntityClass extends EntityClass {
  constructor(engine: EntityHost, entity: EntityDefinition, functions: Record<string, unknown>) {
    super(engine, entity);
    for (const [name, fn] of Object.entries(functions)) {
      if (typeof fn !== "function") continue;
      Object.defineProperty(this, name, {
        value: (record: Rec, ctx: Context) => fn(record, ctx.input, {
          entity: ctx.entity, operation: ctx.operation, input: ctx.input, current: ctx.current,
          records: (n: string) => ctx.tx.records(n), get: (n: string, i: string) => ctx.tx.get(n, i),
        }),
      });
    }
  }
}
