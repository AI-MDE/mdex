// A work item (method/optional-features/collaboration/work-items.md): anything that can be acted on,
// tracked or reclassified, in a hierarchy. Its identity never changes; where it sits changes only by
// `move`, what it is called only by `reclassify`, its status only by its transitions. Nothing is
// deleted: a work item is cancelled. The application's class for it extends this one.
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import { invalid, conflict, forbidden } from "../engine/errors.ts";
import { ContributedEntityClass } from "./ContributedEntityClass.ts";
import { WorkItemsConcept, WorkItemStatus, WorkItemOrigin } from "./WorkItemsConcept.ts";
import { Target } from "./Target.ts";
import { Assignee } from "./Assignee.ts";

/** What only the work item's own operations change (an update refuses them). */
const SYSTEM = ["parent", "type", "origin", "originRef", "originalType", "originalText", "createdAt", "createdBy", "completedAt", "process", "element", "input"];
/** How far an ancestor walk goes before it is a fault: a hierarchy deeper than this is a cycle the store let in. */
const MAX_WALK = 10_000;

export class WorkItemClass extends ContributedEntityClass {
  static readonly concept = WorkItemsConcept.WorkItem;

  // ---- create, update ----

  /** A new work item: open, of an active type, under a parent it may be put under, with its original type and text kept. */
  async beforeCreate(record: Rec, ctx: Context): Promise<void> {
    this.#assertTitle(record);
    await this.activeEntry(WorkItemsConcept.WorkItemType, record.type, "The work item type");
    if (record.parent != null && record.parent !== "") await this.#assertPlacement(String(record[this.key]), String(record.parent), 1, ctx);
    record.status = WorkItemStatus.Open;
    record.origin ??= WorkItemOrigin.Entered;
    // Only promote says a work item came from a comment, and only the process engine a process.
    if ((record.origin === WorkItemOrigin.Comment && !record.originRef) || (record.origin === WorkItemOrigin.Process && !record.process)) throw invalid(`origin ${record.origin} is set by its own operation`);
    record.originalType = record.type;
    record.originalText = record.description ?? record.title ?? null;
    record.createdAt = this.now();
    record.createdBy = ctx.principal.id;
    delete record.completedAt;
    await super.beforeCreate(record, ctx);
  }

  async beforeUpdate(record: Rec, ctx: Context): Promise<void> {
    this.refuseChanged(ctx.current!, record, SYSTEM, "the work item's own operations (move, reclassify, its transitions)");
    this.#assertTitle(record);
    await super.beforeUpdate(record, ctx);
  }

  /** Its title is not blank (work-items.md, WorkItem). */
  #assertTitle(record: Rec) {
    if (typeof record.title !== "string" || record.title.trim() === "") throw invalid("title is required: not blank");
  }

  /** Nothing is deleted: a work item is cancelled. */
  async beforeDelete(_record: Rec, _ctx: Context): Promise<void> {
    throw conflict(`A ${this.name} is not deleted: cancel it`);
  }

  // ---- the lifecycle ----

  async beforeTransition(record: Rec, ctx: Context): Promise<void> {
    if (record.status === WorkItemStatus.Completed) await this.#assertMayCompleteTask(record, ctx);
    if (record.status === WorkItemStatus.Completed) record.completedAt = this.now();
    if (record.status === WorkItemStatus.Open) record.completedAt = null;
    await super.beforeTransition(record, ctx);
  }

  // ---- its own operations: (record, ctx), what the caller sent in ctx.input ----

  /** Gives it another type: the same work item, now checked by the new type's rules. */
  async reclassify(current: Rec, ctx: Context): Promise<Rec> {
    this.#assertNotHeld(current, "reclassified");
    const type = ctx.input.type;
    if (String(type ?? "") === String(current.type)) throw invalid(`${this.name} ${current[this.key]} is already of type ${type}`);
    await this.activeEntry(WorkItemsConcept.WorkItemType, type, "The work item type");
    return this.#rewrite(current, { type }, ctx);
  }

  /** Puts it under another parent (`parent`), or at the top (none): never under itself or its own descendants, within the depth. */
  async move(current: Rec, ctx: Context): Promise<Rec> {
    this.#assertNotHeld(current, "moved");
    const id = String(current[this.key]);
    const parent = ctx.input.parent == null || ctx.input.parent === "" ? null : String(ctx.input.parent);
    if (String(current.parent ?? "") === String(parent ?? "")) return current;
    // The grant on both ends: taking it out of one work item, and putting it into another.
    if (current.parent) ctx.tx.authorize(this.name, "move", await this.#existing(String(current.parent)));
    if (parent) {
      ctx.tx.authorize(this.name, "move", await this.#existing(parent));
      await this.#assertPlacement(id, parent, await this.#height(id), ctx);
    }
    return this.#rewrite(current, { parent }, ctx);
  }

  /** Links it to a target (`target`, and `name`): a record, a design element, a passage. */
  async link(current: Rec, ctx: Context): Promise<Rec> {
    const data = { workItem: current[this.key], target: ctx.input.target, ...(ctx.input.name ? { name: ctx.input.name } : {}) };
    return this.carryOut(WorkItemsConcept.Link, (link, c) => link.create(data, c), ctx, { operation: "create", input: data });
  }

  /** Removes a link, by its target (`target`) or its `name`; it stays in history. */
  async unlink(current: Rec, ctx: Context): Promise<{ unlinked: boolean }> {
    const linkEntity = this.entityOf(WorkItemsConcept.Link);
    const links = await this.engine.readWhere(linkEntity, { workItem: current[this.key] });
    const found = links.find((l) => (ctx.input.name ? l.name === ctx.input.name : Target.from(ctx.input.target, "target").same(l.target)));
    if (!found) throw invalid(`${this.name} ${current[this.key]} has no such link`);
    await this.carryOut(WorkItemsConcept.Link, (link, c) => link.delete(found, c), ctx, { operation: "delete", current: found });
    return { unlinked: true };
  }

  /** It, with its descendants at any depth: each the caller may read (a child by its own grants, not its parent's). */
  async tree(current: Rec, ctx: Context): Promise<Rec> {
    const all = await this.engine.readAll(this.name);
    const children = new Map<string, Rec[]>();
    for (const r of all) if (r.parent) (children.get(String(r.parent)) ?? children.set(String(r.parent), []).get(String(r.parent))!).push(r);
    const grow = (r: Rec, depth: number): Rec => {
      if (depth > MAX_WALK) throw new Error(`${this.name}: the hierarchy under ${current[this.key]} has a cycle`);
      return { ...r, children: (children.get(String(r[this.key])) ?? []).filter((c) => ctx.tx.allows(this.name, "get", c)).map((c) => grow(c, depth + 1)) };
    };
    return grow(current, 0);
  }

  /** Its history: every change, who made it and when. */
  async history(current: Rec, ctx: Context): Promise<unknown[]> {
    return ctx.tx.history(this.name, String(current[this.key]));
  }

  // ---- the hierarchy ----

  /**
   * `id` (with a subtree `height` high) may go under `parent`: the parent exists, is not `id` or one
   * of its descendants (its ancestors, read in this transaction, do not include `id`), and the
   * deepest of the subtree stays within the depth.
   */
  async #assertPlacement(id: string, parent: string, height: number, _ctx: Context) {
    const ancestors = await this.#ancestors(parent);
    if (parent === id || ancestors.includes(id)) throw invalid(`${this.name} ${id} cannot go under ${parent}: that is itself or one of its own descendants`);
    const max = this.settings.maxDepth;
    const depth = ancestors.length + height;   // the parent's depth (its ancestors and itself), then the subtree under it
    if (max && depth > max) throw invalid(`${this.name} ${id} cannot go under ${parent}: the hierarchy would be ${depth} deep, and it goes ${max} deep at most`);
  }

  /** The parent's ancestors and itself, nearest first. */
  async #ancestors(id: string): Promise<string[]> {
    const out: string[] = [];
    for (let at: string | null = id; at; ) {
      if (out.includes(at) || out.length > MAX_WALK) throw new Error(`${this.name}: the hierarchy above ${id} has a cycle`);
      const record = await this.#existing(at);
      out.push(at);
      at = record.parent ? String(record.parent) : null;
    }
    return out;
  }

  /** How many levels it and its descendants take: 1 for a work item with no children. */
  async #height(id: string): Promise<number> {
    const all = await this.engine.readAll(this.name);
    const below = (at: string, depth: number): number => {
      if (depth > MAX_WALK) throw new Error(`${this.name}: the hierarchy under ${id} has a cycle`);
      const kids = all.filter((r) => String(r.parent ?? "") === at);
      return 1 + (kids.length ? Math.max(...kids.map((k) => below(String(k[this.key]), depth + 1))) : 0);
    };
    return below(id, 0);
  }

  async #existing(id: string): Promise<Rec> {
    const record = await this.engine.readOne(this.name, id);
    if (!record) throw invalid(`${this.name} ${id} not found`);
    return record;
  }

  /**
   * A process's user task (a work item with its process's `element`) is completed by whom it is
   * assigned to: an active assignment of it to the caller's user, a role they hold, a record that is
   * them (case-work.md: who may complete is the Candidate and Responsible assignments). The system
   * and the Workbench's bypass are not held to it; a work item no process runs is not either.
   */
  async #assertMayCompleteTask(record: Rec, ctx: Context) {
    if (!record.process || !record.element || ctx.tx.bypass) return;
    const id = String(record[this.key]);
    const assignments = await this.engine.readWhere(this.entityOf(WorkItemsConcept.Assignment), { active: true });
    const held = assignments.some((a) => String(a.workItem) === id && a.active === true && Assignee.matches(ctx.principal, a.assignee));
    if (!held) throw forbidden(`${this.name} ${id} is a task of the process ${record.process}: it is completed by whom it is assigned to`);
  }

  /** While its process runs, only the process moves or reclassifies a process work item. */
  #assertNotHeld(current: Rec, what: string) {
    if (current.process && current.status === WorkItemStatus.Open) throw conflict(`${this.name} ${current[this.key]} runs the process ${current.process}: it is not ${what} while it runs`);
  }

  /** Writes a change only its own operation makes: validated, its rules and constraints checked (the new type's), with its history. */
  async #rewrite(current: Rec, change: Rec, ctx: Context): Promise<Rec> {
    const record = { ...current, ...change };
    const c = ctx.derive({ current });
    await this.validate(record, c);
    await this.checkRules(record, c);
    await this.write(record, c, "update");
    return record;
  }
}
