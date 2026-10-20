// A target is checked when it is written (case-work.md §3): of a kind the application allows, and
// there: a record that exists (and that the caller may read), a design element in the loaded model.
// A design element's title is kept on the target, so it is still shown once the element is gone.
import { invalid } from "../engine/errors.ts";
import type { Context } from "../entity/Context.ts";
import type { EntityHost } from "../entity/EntityHost.ts";
import { Target } from "./Target.ts";
import { TargetKind } from "./TargetKind.ts";
import { DesignElements } from "./DesignElements.ts";

export type Allowed = { records: string[]; design: string[]; artifacts?: boolean };

export class TargetCheck {
  readonly #host: EntityHost;

  constructor(host: EntityHost) { this.#host = host; }

  /** The target, checked, with a design element's title filled in; refused (422) otherwise. */
  async checked(value: unknown, allowed: Allowed, ctx: Context, name: string): Promise<Target> {
    const target = Target.from(value, name);
    switch (target.kind) {
      case TargetKind.Record: {
        if (!allowed.records.includes(target.entity!)) throw invalid(`${name}: a ${target.entity} record is not something this may be about (${allowed.records.join(", ") || "none"})`);
        const record = await this.#host.readOne(target.entity!, target.id);
        if (!record) throw invalid(`${name}: ${target.entity} ${target.id} not found`);
        if (!ctx.tx.allows(target.entity!, "get", record)) throw invalid(`${name}: ${target.entity} ${target.id} not found`);
        return target;
      }
      case TargetKind.Design: {
        if (!allowed.design.includes(target.meta!)) throw invalid(`${name}: a design ${target.meta} is not something this may be about (${allowed.design.join(", ") || "none"})`);
        const title = new DesignElements(this.#host.entities as never, this.#host.useCases).titleOf(target.meta!, target.id);
        if (title === undefined) throw invalid(`${name}: the design has no ${target.meta} ${target.id}`);
        return target.withTitle(target.title ?? title ?? undefined);
      }
      case TargetKind.Artifact:
        if (!allowed.artifacts) throw invalid(`${name}: a passage of the specs is not something this may be about`);
        return target;
      default:
        throw invalid(`${name}: a ${target.kind} is not something this may be about`);
    }
  }
}
