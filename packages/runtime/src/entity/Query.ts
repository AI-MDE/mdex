import type { Rec } from "./types.ts";

/** A read: `beforeQuery` handlers narrow it, never widen it. */
export class Query {
  readonly kind: "list" | "get";
  readonly filters: Rec;
  readonly #conditions: ((record: Rec) => boolean)[] = [];

  constructor(kind: "list" | "get", filters: Rec = {}) {
    this.kind = kind;
    this.filters = filters;
  }

  /** Keeps only the records the condition holds for. */
  where(condition: (record: Rec) => boolean): this {
    this.#conditions.push(condition);
    return this;
  }

  /** A list's filters compare as text, so `?credit=500` and `?active=true` match a number and a boolean. */
  matches(record: Rec): boolean {
    return Object.entries(this.filters).every(([attr, value]) => String(record[attr] ?? "") === String(value))
      && this.#conditions.every((condition) => condition(record));
  }
}
