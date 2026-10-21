import type { EntityDefinition } from "../meta/model-types.ts";
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import type { Logger } from "../services/Logger.ts";

/** What the rule book needs from the engine. */
export interface RuleHost {
  readonly entities: Map<string, EntityDefinition>;
  readAll(entity: string): Promise<Rec[]>;
  /** The records whose attributes have these values: the store narrows the read. */
  find(entity: string, where: Rec): Promise<Rec[]>;
  /** Calls a `code` rule's method on the Entity Class of `entity`. */
  callRule(entity: string, method: string, record: Rec, ctx: Context): Promise<unknown>;
  /** The engine's log (the application's), where each rule's verdict is written at debug. */
  readonly log?: Logger;
}
