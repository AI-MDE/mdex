// A remark about one target (method/optional-features/collaboration/comments.md): a record of an
// entity that applies comments (a work item among them), or a design element. Never changed; read
// by what it is about (only those who may read the record see its comments); deleted with its
// record. A comment that needs action is promoted into a work item, which keeps it as its origin.
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import { invalid, conflict } from "../engine/errors.ts";
import { ContributedEntityClass } from "./ContributedEntityClass.ts";
import { WorkItemsConcept, WorkItemOrigin } from "./WorkItemsConcept.ts";
import { Target } from "./Target.ts";
import { TargetKind } from "./TargetKind.ts";

export class CommentClass extends ContributedEntityClass {
  static readonly concept = WorkItemsConcept.Comment;

  /** Adds a comment (`about`, `text`). */
  async add(_none: Rec | undefined, ctx: Context): Promise<Rec> {
    return this.create(ctx.input, ctx);
  }

  async beforeCreate(record: Rec, ctx: Context): Promise<void> {
    record.about = (await this.targets.checked(record.about, { records: this.settings.commentRecords, design: this.settings.commentDesign }, ctx, "about")).toJSON();
    if (typeof record.text !== "string" || record.text.trim() === "") throw invalid("text is required");
    record.createdAt = this.now();
    record.createdBy = ctx.principal.id;
    await super.beforeCreate(record, ctx);
  }

  async beforeUpdate(_record: Rec, _ctx: Context): Promise<void> {
    throw conflict(`A ${this.name} is not changed: add another`);
  }

  /** `?about=Entity:id` (or `design:kind:id`): the comments about one target. Each read by what it is about. */
  async list(filters: Rec | undefined, ctx: Context): Promise<Rec[]> {
    const { about, ...rest } = filters ?? {};
    const rows = await super.list(Object.keys(rest).length ? rest : undefined, ctx);
    const target = about == null ? null : Target.from(about, "about");
    const readable = await this.#readable(rows, ctx);
    return rows.filter((c) => (!target || target.same(c.about)) && readable(c)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  async find(id: string, ctx: Context): Promise<Rec | undefined> {
    const record = await super.find(id, ctx);
    return record && (await this.#readable([record], ctx))(record) ? record : undefined;
  }

  /**
   * Makes a work item of it (`type`, and `title`, else the comment's start): its origin the
   * comment, linked to what the comment is about. The comment stays in its thread, unchanged.
   */
  async promote(current: Rec, ctx: Context): Promise<Rec> {
    const text = String(current.text);
    const data: Rec = {
      type: ctx.input.type, title: ctx.input.title ?? (text.length > 80 ? `${text.slice(0, 77)}…` : text), description: text,
      origin: WorkItemOrigin.Comment, originRef: String(current[this.key]), ...(ctx.input.parent ? { parent: ctx.input.parent } : {}),
    };
    const workItem = await this.carryOut(WorkItemsConcept.WorkItem, (w, c) => w.create(data, c), ctx, { operation: "create", input: data });
    const about = Target.from(current.about);
    const linkable = about.kind === TargetKind.Record ? this.settings.aboutRecords.includes(about.entity!) : about.kind === TargetKind.Design && this.settings.aboutDesign.includes(about.meta!);
    if (linkable) {
      const link = { workItem: workItem[this.engine.entityClass(this.entityOf(WorkItemsConcept.WorkItem)).key], target: current.about };
      await this.carryOut(WorkItemsConcept.Link, (l, c) => l.create(link, c), ctx, { operation: "create", input: link });
    }
    return workItem;
  }

  /** Whether the caller may read a comment: what it is about, a record by its own read grant; a design element, by the comment's. */
  async #readable(comments: Rec[], ctx: Context): Promise<(comment: Rec) => boolean> {
    const records = new Map<string, Rec | undefined>();
    for (const c of comments) {
      const t = c.about as Rec | undefined;
      if (t?.kind === TargetKind.Record) { const k = `${t.entity}|${t.id}`; if (!records.has(k)) records.set(k, await this.engine.readOne(String(t.entity), String(t.id))); }
    }
    return (comment) => {
      const t = comment.about as Rec | undefined;
      if (t?.kind !== TargetKind.Record) return true;
      const record = records.get(`${t.entity}|${t.id}`);
      return !!record && ctx.tx.allows(String(t.entity), "get", record);
    };
  }
}
