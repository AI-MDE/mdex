import type { EntityDefinition } from "../meta/model-types.ts";
import type { Context } from "./Context.ts";
import type { Rec } from "./types.ts";
import type { EntityClass } from "./EntityClass.ts";
import type { UserProvisioner } from "@omnibuilder/auth";

/** What an Entity Class needs from the engine. */
export interface EntityHost {
  readonly entities: Map<string, EntityDefinition>;
  /** The use cases, by name (each with its design id): what a design target may name. */
  readonly useCases?: Map<string, unknown>;
  /** Keeps the users in step with the records that are people (the user-account Feature); none: no users are kept. */
  readonly users?: UserProvisioner;
  readAll(entity: string): Promise<Rec[]>;
  readOne(entity: string, id: string): Promise<Rec | undefined>;
  /** The records whose attributes have these values (all of them, with none). */
  readWhere(entity: string, where: Rec): Promise<Rec[]>;
  /** Whether a principal may link a record to a user who already exists (the user-account Feature). */
  linksUsers(principal: import("./types.ts").Principal): boolean;
  entityClass(entity: string): EntityClass;
  checkRules(e: EntityDefinition, record: Rec, ids: string[] | undefined, ctx: Context): Promise<void>;
  checkConstraints(e: EntityDefinition, record: Rec, ctx: Context): Promise<void>;
  /** Stores the record (if `expected` holds), records its history, and adds it to the transaction's changes. */
  write(e: EntityDefinition, record: Rec, ctx: Context, action?: string): Promise<void>;
  /** Removes the record, with its history, and adds it to the transaction's changes. */
  removeRecord(e: EntityDefinition, current: Rec, ctx: Context): Promise<void>;
}
