// What a contributed concept is about (method/metamodel/feature.md, the target type): a link's
// target, a comment's `about`, an assignee that is a record. A value, compared by what it refers to;
// stored as columns (`<column>_kind`, `_entity`, `_meta`, `_id`, `_anchor`, `_title`), so finding
// everything about a thing is a plain query.
import { invalid } from "../engine/errors.ts";
import type { Rec } from "../entity/types.ts";
import { TargetKind, isTargetKind, type TargetKindValue } from "./TargetKind.ts";

/** The parts a target is stored as, in order: each `<column>_<part>`. */
export const TARGET_PARTS = ["kind", "entity", "meta", "id", "anchor", "title"] as const;

export class Target {
  readonly kind: TargetKindValue;
  /** A record's entity. */
  readonly entity?: string;
  /** A design element's kind (`entity`, `rule`, `use-case` …). */
  readonly meta?: string;
  /** The record's key, the element's id, or the file. */
  readonly id: string;
  /** A passage within an artifact. */
  readonly anchor?: string;
  /** A design element's or an artifact's title when attached, kept when it is gone. */
  readonly title?: string;

  constructor({ kind, entity, meta, id, anchor, title }: { kind: TargetKindValue; entity?: string; meta?: string; id: string; anchor?: string; title?: string }) {
    this.kind = kind;
    this.entity = entity || undefined;
    this.meta = meta || undefined;
    this.id = id;
    this.anchor = anchor || undefined;
    this.title = title || undefined;
  }

  /** A target from a stored or sent value; refused when it is not one. `name` is the attribute, for the message. */
  static from(value: unknown, name = "target"): Target {
    const v = (typeof value === "string" ? Target.#parseText(value) : value) as Rec | null;
    if (!v || typeof v !== "object") throw invalid(`${name} must be a target: { kind, entity or meta, id }`);
    if (!isTargetKind(v.kind)) throw invalid(`${name}.kind must be one of ${Object.values(TargetKind).join(", ")}`);
    const id = v.id == null ? "" : String(v.id).trim();
    if (!id) throw invalid(`${name}.id is required`);
    if (v.kind === TargetKind.Record && !v.entity) throw invalid(`${name}: a record target names its entity`);
    if (v.kind === TargetKind.Design && !v.meta) throw invalid(`${name}: a design target names the element's kind (meta)`);
    const text = (x: unknown) => (x == null || x === "" ? undefined : String(x));
    return new Target({ kind: v.kind, entity: text(v.entity), meta: text(v.meta), id, anchor: text(v.anchor), title: text(v.title) });
  }

  /** `Entity:id`, `design:kind:id`, or `artifact:file#anchor`, as a query parameter may give it. */
  static #parseText(text: string): Rec | null {
    if (text.startsWith("design:")) { const [, meta, ...id] = text.split(":"); return { kind: TargetKind.Design, meta, id: id.join(":") }; }
    if (text.startsWith("artifact:")) { const [file, anchor] = text.slice(9).split("#"); return { kind: TargetKind.Artifact, id: file, anchor }; }
    const at = text.indexOf(":");
    return at > 0 ? { kind: TargetKind.Record, entity: text.slice(0, at), id: text.slice(at + 1) } : null;
  }

  /** What it refers to, whatever its title: two targets with the same key are the same thing. */
  get key(): string { return [this.kind, this.entity ?? this.meta ?? "", this.id, this.anchor ?? ""].join("|"); }

  same(other: unknown): boolean {
    try { return Target.from(other).key === this.key; } catch { return false; }
  }

  /** As stored on the record. */
  toJSON(): Rec {
    return Object.fromEntries(TARGET_PARTS.map((p) => [p, this[p] ?? null]).filter(([, v]) => v != null));
  }

  withTitle(title: string | undefined): Target { return new Target({ ...this, title }); }
}
