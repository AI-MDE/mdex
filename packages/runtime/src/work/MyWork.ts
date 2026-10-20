// "My work" (work-items.md, Glossary): the caller's active assignments, to their user, a role they
// hold, a record that is them (the user-account Feature's records), or them as an agent; each with
// its work item and that work item's root. Only work items the caller may read.
import type { Engine } from "../engine/Engine.ts";
import type { Caller } from "../engine/Caller.ts";
import { principalOf } from "../engine/Caller.ts";
import type { Rec } from "../entity/types.ts";
import { WorkItemsSettings } from "./WorkItemsSettings.ts";
import { WorkItemsConcept } from "./WorkItemsConcept.ts";
import { TargetKind } from "./TargetKind.ts";

export type WorkFilter = { type?: string; assignmentType?: string };

export class MyWork {
  readonly #engine: Engine;
  readonly #settings: WorkItemsSettings;

  constructor(engine: Engine) {
    this.#engine = engine;
    this.#settings = new WorkItemsSettings(engine.entities);
  }

  /** Whether the design has work items at all. */
  get available(): boolean { return !!this.#settings.entityOf(WorkItemsConcept.Assignment) && !!this.#settings.entityOf(WorkItemsConcept.WorkItem); }

  async of(caller: Caller, filter: WorkFilter = {}): Promise<{ assignment: Rec; workItem: Rec; root: Rec }[]> {
    const principal = principalOf(caller);
    const assignment = this.#settings.required(WorkItemsConcept.Assignment), workItem = this.#settings.required(WorkItemsConcept.WorkItem);
    const mine = (a: Rec) => {
      const t = (a.assignee ?? {}) as Rec;
      switch (t.kind) {
        case TargetKind.User: case TargetKind.Agent: return t.id === principal.id;
        case TargetKind.Role: return principal.roles.some((r) => r.toLowerCase() === String(t.id).toLowerCase());
        case TargetKind.Record: return (principal.records ?? []).some((r) => r.entity === t.entity && String(r.id) === String(t.id));
        default: return false;
      }
    };
    const out = [];
    for (const a of await this.#engine.readWhere(assignment, { active: true })) {
      if (a.active !== true || !mine(a) || (filter.assignmentType && a.type !== filter.assignmentType)) continue;
      const item = await this.#engine.readOne(workItem, String(a.workItem));
      if (!item || (filter.type && item.type !== filter.type)) continue;
      if (!caller.bypass && !this.#engine.allowsAs(caller, workItem, "get", item)) continue;
      out.push({ assignment: a, workItem: item, root: await this.#root(workItem, item) });
    }
    return out;
  }

  async #root(entity: string, item: Rec): Promise<Rec> {
    let at = item;
    for (let i = 0; at.parent && i < 10_000; i++) {
      const up = await this.#engine.readOne(entity, String(at.parent));
      if (!up) break;
      at = up;
    }
    return at;
  }
}
