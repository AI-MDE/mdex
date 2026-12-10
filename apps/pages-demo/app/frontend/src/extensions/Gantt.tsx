// A Gantt chart: a panel type this application registers (pages-extensions.md, core 1). The records a List would show,
// each a bar from its start date to its end date, in rows grouped by one field (a project, a person), on a scale of
// months with today marked. Where the panel may change the dates (they are editable and its update operation is the
// person's), a bar is dragged to move it and its right end to lengthen it: a change in the page's draft, which the
// page's one Save sends. A click chooses the record, as a list's row does.
//
//   { type: 'Gantt', entity, from, start: <date field>, end: <date field>, group?: <field>, select: [...], chooses?, update? }
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PanelProps, RowView, FieldView } from "./types.ts";

const DAY = 86_400_000;
const dayOf = (s: unknown) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? "")); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : null; };
const dateOf = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
const MONTH = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });

type Drag = { key: string; how: "move" | "end"; x0: number; by: number; perDay: number };

export function Gantt({ page, name, spec }: PanelProps) {
  const v = page.view(name);
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const field = (f: string): FieldView | undefined => v.fields.find((x: FieldView) => x.field === f);
  const [heading] = v.fields.filter((f: FieldView) => ![spec.start, spec.end, spec.group].includes(f.field));
  const may = (f: string) => !!field(f)?.edit && v.may.update.ok;

  // each record's bar, its dates as they are (and as the drag would leave them)
  const bars = v.rows.map((r: RowView) => {
    let start = dayOf(r.values[spec.start]), end = dayOf(r.values[spec.end]) ?? start;
    if (start != null && end != null && drag?.key === r.key) {
      if (drag.how === "move") { start += drag.by; end += drag.by; } else end = Math.max(start, end + drag.by);
    }
    return { r, start, end };
  }).filter((b): b is { r: RowView; start: number; end: number } => b.start != null && b.end != null);
  if (!bars.length) return <p className="empty">Nothing with a {field(spec.start)?.label ?? spec.start} to draw.</p>;

  // the scale: whole months around every bar
  const lo = Math.min(...bars.map((b) => b.start)), hi = Math.max(...bars.map((b) => b.end));
  const first = new Date(lo * DAY), last = new Date(hi * DAY);
  const months: number[] = [];
  for (let y = first.getUTCFullYear(), m = first.getUTCMonth(); Date.UTC(y, m, 1) / DAY <= hi; m === 11 ? (y++, m = 0) : m++) months.push(Date.UTC(y, m, 1) / DAY);
  const from = months[0], to = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1) / DAY, span = to - from;
  const at = (d: number) => `${((d - from) / span) * 100}%`;
  const today = Math.floor(Date.now() / DAY);

  // the rows: grouped by a field (its records' labels), in the order the records come
  const groupLabel = (r: RowView) => { const f = spec.group && field(spec.group); const val = spec.group ? r.values[spec.group] : ""; const o = f && f.options?.find((x: string | { value: string; label: string }) => typeof x === "object" && x.value === String(val)); return typeof o === "object" ? o.label : String(val ?? "") || "—"; };
  const groups = new Map<string, typeof bars>();
  for (const b of bars) { const g = spec.group ? groupLabel(b.r) : ""; groups.set(g, [...(groups.get(g) ?? []), b]); }

  const start = (e: ReactPointerEvent, r: RowView, how: Drag["how"]) => {
    if (!(how === "move" ? may(spec.start) && may(spec.end) : may(spec.end))) return;
    e.preventDefault(); e.stopPropagation();
    const width = track.current?.getBoundingClientRect().width ?? 1, perDay = width / span, x0 = e.clientX;
    let by = 0;
    setDrag({ key: r.key, how, x0, by, perDay });
    const mv = (ev: PointerEvent) => { by = Math.round((ev.clientX - x0) / perDay); setDrag({ key: r.key, how, x0, by, perDay }); };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); setDrag(null);
      if (!by) return;
      const s = dayOf(r.values[spec.start])!, en = dayOf(r.values[spec.end]) ?? s;
      if (how === "move") { page.edit(name, r.key, spec.start, dateOf(s + by)); page.edit(name, r.key, spec.end, dateOf(en + by)); }
      else page.edit(name, r.key, spec.end, dateOf(Math.max(s, en + by)));
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };

  return (
    <div className="gantt" role="figure" aria-label={`${spec.title ?? name}: from ${dateOf(from)} to ${dateOf(to - 1)}`}>
      <div className="gantt-head">
        <span className="gantt-label" />
        <div className="gantt-track" ref={track}>
          {months.map((m) => <span key={m} className="gantt-month" style={{ left: at(m) }}>{MONTH.format(new Date(m * DAY))}{new Date(m * DAY).getUTCMonth() === 0 || m === from ? ` ${new Date(m * DAY).getUTCFullYear()}` : ""}</span>)}
        </div>
      </div>
      {[...groups].map(([g, list]) => (
        <div key={g} className="gantt-group">
          {spec.group && <div className="gantt-group-title">{g}</div>}
          {list.map(({ r, start: s, end: en }) => (
            <div key={r.key} className={`gantt-row${r.chosen ? " chosen" : ""}`} onClick={spec.chooses ? () => page.choose(spec.chooses, r.key) : undefined}>
              <span className="gantt-label" title={label(r, heading)}>{label(r, heading)}</span>
              <div className="gantt-track">
                {months.map((m) => <span key={m} className="gantt-tick" style={{ left: at(m) }} />)}
                {today >= from && today < to && <span className="gantt-today" style={{ left: at(today) }} title={`Today, ${dateOf(today)}`} />}
                <span className={`gantt-bar${drag?.key === r.key ? " dragging" : ""}${may(spec.start) && may(spec.end) ? " movable" : ""}`}
                  style={{ left: at(s), width: `max(4px, ${((en - s + 1) / span) * 100}%)` }}
                  title={`${label(r, heading)}: ${dateOf(s)} to ${dateOf(en)}${may(spec.start) ? " (drag to move it)" : ""}`}
                  onPointerDown={(e) => start(e, r, "move")}>
                  <span className="gantt-bar-text">{dateOf(s).slice(5)} – {dateOf(en).slice(5)}</span>
                  {may(spec.end) && <span className="gantt-end" title="Drag to change the end" onPointerDown={(e) => start(e, r, "end")} />}
                </span>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// a record's label: its first field, a link by its record's label
const label = (r: RowView, f?: FieldView) => {
  if (!f || r.values[f.field] == null) return r.key;
  const o = f.options?.find((x) => typeof x === "object" && x.value === String(r.values[f.field]));
  return typeof o === "object" ? o.label : String(r.values[f.field]);
};
