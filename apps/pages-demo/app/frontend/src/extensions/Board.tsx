// A Kanban board: a panel type this application registers (pages-extensions.md, core 1), not one the framework has.
// The same records a List would show, as cards in lanes by one field (a status, a choice). Dragging a card to another
// lane runs the operation the model gives for that move (a transition: WorkItem.complete), at once; with no
// transition, a lane field the panel may edit is changed in the page's draft, and the page's one Save sends it. A lane
// the card can't go to says why. Its data comes from the page (page.view), like every panel's.
//
//   { type: 'Board', entity, from, lane: <field>, lanes?: [values], select: [...], operations: [...], chooses? }
import { useState } from "react";
import type { PanelProps, RowView, FieldView } from "./types.ts";

export function Board({ page, name, spec, model }: PanelProps) {
  const v = page.view(name);
  const [dragging, setDragging] = useState<RowView | null>(null);
  const laneField: FieldView | undefined = v.fields.find((f: FieldView) => f.field === spec.lane);
  const lanes: string[] = spec.lanes ?? laneField?.values ?? [...new Set<string>(v.rows.map((r: RowView) => String(r.values[spec.lane] ?? "")))];
  const transitions: Transition[] = model.entities[v.entity]?.transitions ?? [];
  const [heading, ...rest] = v.fields.filter((f: FieldView) => f.field !== spec.lane);

  // How a card gets from its lane to another: { op } (a transition), { edit } (the draft), or { why } (it can't).
  const route = (row: RowView, lane: string): { op?: string; edit?: true; why?: string } => {
    const from = String(row.values[spec.lane] ?? "");
    if (from === lane) return { why: "it is there" };
    const t = transitions.find((x) => x.to === lane && x.from.includes(from));
    if (t) return v.actions.includes(t.operation) ? { op: t.operation } : { why: `${t.operation} is not for your roles, or not on this board` };
    if (transitions.length) return { why: `no step goes from ${from} to ${lane}` };
    if (laneField?.edit && v.may.update.ok) return { edit: true };
    return { why: v.may.update.why ?? `${spec.lane} is not to be changed here` };
  };
  const drop = async (row: RowView, lane: string) => {
    const r = route(row, lane);
    if (r.op) await page.run(r.op, { id: row.key }, `${label(row, heading)}: ${lane}`);
    else if (r.edit) page.edit(name, row.key, spec.lane, lane);
    else if (r.why !== "it is there") page.say(`Can't move ${label(row, heading)} to ${lane}: ${r.why}`);
  };

  return (
    <div className="board" role="list" aria-label={`${spec.title ?? name} by ${laneField?.label ?? spec.lane}`}>
      {lanes.map((lane) => {
        const cards = v.rows.filter((r: RowView) => String(r.values[spec.lane] ?? "") === lane);
        const way = dragging ? route(dragging, lane) : null;
        const open = !!way && (!!way.op || !!way.edit);
        return (
          <section key={lane} role="listitem" aria-label={lane}
            className={`board-lane${dragging ? (open ? " can-drop" : " no-drop") : ""}`}
            title={dragging && way?.why && way.why !== "it is there" ? `Can't: ${way.why}` : undefined}
            onDragOver={(e) => { if (open) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); const row = dragging; setDragging(null); if (row) void drop(row, lane); }}>
            <h4>{lane || "—"} <span className="board-count">{cards.length}</span></h4>
            {cards.map((r: RowView) => (
              <article key={r.key} className={`board-card${r.chosen ? " chosen" : ""}${r.isNew ? " new" : ""}`}
                draggable={!page.busy} aria-selected={r.chosen}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setDragging(r); }}
                onDragEnd={() => setDragging(null)}
                onClick={spec.chooses ? () => page.choose(spec.chooses, r.key) : undefined}>
                <b>{label(r, heading)}</b>
                {rest.filter((f: FieldView) => r.values[f.field] != null && r.values[f.field] !== "").map((f: FieldView) => (
                  <span key={f.field} className="board-field"><span>{f.label}</span> {shown(f, r.values[f.field])}</span>
                ))}
              </article>
            ))}
            {!cards.length && <p className="board-empty">None</p>}
          </section>
        );
      })}
    </div>
  );
}

type Transition = { from: string[]; to: string; operation: string };
const label = (r: RowView, f?: FieldView) => (f && r.values[f.field] != null ? shown(f, r.values[f.field]) : r.key);
// a link's value by its record's label, a date as it is, anything else as text
const shown = (f: FieldView, value: unknown) => {
  const o = f.options?.find((x) => typeof x === "object" && x.value === String(value));
  return typeof o === "object" ? o.label : String(value);
};
