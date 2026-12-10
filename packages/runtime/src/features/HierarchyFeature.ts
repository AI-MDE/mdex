import { Feature } from "./Feature.ts";
import { RuntimeError } from "../engine/errors.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import type { Context } from "../entity/Context.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";

type Rec = Record<string, unknown>;
type Config = { parent?: string; maxDepth?: number; deleteWithChildren?: "refuse" | "cascade" | "reparent" };

const refused = (message: string, rule: string) => new RuntimeError(422, message, [], { code: "invalid-input", rule });
const idOf = (v: unknown) => (v && typeof v === "object" ? (v as Rec).id : v);

/**
 * hierarchy: records nest under a parent of their own kind (the Method's optional Feature). Its promises:
 *   no-cycle     a record can't become its own ancestor;
 *   depth-limit  with maxDepth, nothing nests deeper (the moved record's whole subtree counted);
 *   deleteWithChildren: refuse (the default) a record with children; cascade (the branch goes); reparent (the
 *                children move to its parent).
 */
export class HierarchyFeature extends Feature {
  constructor() { super("hierarchy"); }

  initHooks(entity: EntityClass, config: Config = {}) {
    const parent = config.parent || "parent";
    const key = entity.key;
    const read = (id: unknown, ctx: Context) => (id == null || id === "" ? undefined : entity.engine.readOne(entity.name, String(id))) as Promise<Rec | undefined> | undefined;

    entity.addHandler(LifecyclePoint.Validate, async (record: Rec, ctx: Context) => {
      const own = String(record[key]);
      let depth = 1, at = idOf(record[parent]);
      const seen = new Set<string>();
      while (at != null && at !== "") {
        if (String(at) === own) throw refused(`${entity.name} ${own} can't be placed under itself or one of its own descendants.`, "no-cycle");
        if (seen.has(String(at))) break;   // a loop already stored elsewhere: not this record's to answer for
        seen.add(String(at));
        depth++;
        at = idOf((await read(at, ctx))?.[parent]);
      }
      if (config.maxDepth && config.maxDepth > 0) {
        // the record's own subtree moves with it: its deepest descendant counts
        const all = (await ctx.tx.records(entity.name)) as Rec[];
        const below = (id: string): number => Math.max(0, ...all.filter((r) => String(idOf(r[parent])) === id && String(r[key]) !== id).map((r) => 1 + below(String(r[key]))));
        if (depth + below(own) > config.maxDepth) throw refused(`${entity.name} nests at most ${config.maxDepth} deep.`, "depth-limit");
      }
    });

    entity.addHandler(LifecyclePoint.BeforeDelete, async (current: Rec, ctx: Context) => {
      const mode = config.deleteWithChildren || "refuse";
      const children = ((await ctx.tx.records(entity.name)) as Rec[]).filter((r) => String(idOf(r[parent])) === String(current[key]));
      if (!children.length) return;
      if (mode === "refuse") throw new RuntimeError(409, `${entity.name} ${current[key]} has ${children.length} under it: move or remove them first.`, [], { code: "conflict", rule: "delete-with-children" });
      for (const child of children) {
        if (mode === "cascade") await ctx.tx.run(entity.name, "delete", { id: child[key] });
        else await ctx.tx.run(entity.name, "update", { id: child[key], data: { [parent]: current[parent] ?? null } });
      }
    });
  }
}
