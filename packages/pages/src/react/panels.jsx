// The generic panels. Each draws what the orchestrator's view() gives it: no fetch, no knowledge of the entity.
import { useEffect, useRef, useState } from 'react';
import { Field } from './Field.jsx';

/** A list's columns as this person set them (OWF: chosen, moved, resized): { order, hidden, widths }, over the page's. */
export function columnsOf(fields, cols) {
    const byField = Object.fromEntries(fields.map(f => [f.field, f]));
    const order = [...(cols?.order ?? []).filter(k => byField[k]), ...fields.map(f => f.field).filter(k => !(cols?.order ?? []).includes(k))];
    return order.filter(k => !(cols?.hidden ?? []).includes(k)).map(k => ({ ...byField[k], width: cols?.widths?.[k] }));
}

export function List({ page, name, spec, cols, setCols }) {
    const [term, setTerm] = useState('');
    const [dragging, setDragging] = useState(null);
    const resizing = useRef(false);
    const v = page.view(name, term);
    const shown = columnsOf(v.fields, cols);
    // a header clicked: sorted by it, again the other way, a third time as the page has it
    const sort = cols?.sort;
    const sortBy = field => setCols?.({ ...cols, sort: sort?.field !== field ? { field, dir: 'asc' } : sort.dir === 'asc' ? { field, dir: 'desc' } : undefined });
    const rows = !sort ? v.rows : [...v.rows].sort((a, b) => {
        const x = a.values[sort.field], y = b.values[sort.field];
        const c = x == null ? 1 : y == null ? -1 : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
        return sort.dir === 'desc' ? -c : c;
    });
    const all = v.fields.map(f => f.field);
    const move = (from, to) => {
        const order = columnsOf(v.fields, { ...cols, hidden: [] }).map(f => f.field), i = order.indexOf(from), j = order.indexOf(to);
        order.splice(i, 1); order.splice(j, 0, from);
        setCols?.({ ...cols, order });
    };
    // a header's edge: its width. The header itself is dragged to move it, so the edge stops that drag from starting
    // (a real mouse would otherwise start moving the column, and its width never change)
    const widen = (field, e) => {
        e.preventDefault(); e.stopPropagation();
        resizing.current = true;
        const th = e.currentTarget.parentElement, start = e.clientX, w0 = th.getBoundingClientRect().width;
        const widths = Object.fromEntries([...th.parentElement.children].filter(x => x.dataset.col).map(x => [x.dataset.col, Math.round(x.getBoundingClientRect().width)]));
        const mv = ev => setCols?.({ ...cols, widths: { ...widths, ...(cols?.widths ?? {}), [field]: Math.max(40, Math.round(w0 + ev.clientX - start)) } });
        const up = () => { setTimeout(() => { resizing.current = false; }); // the click that ends a resize sorts nothing
            removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up);
    };
    void all;
    const changes = v.may.remove.ok || rows.some(r => r.isNew);
    const editable = (r, f) => f.field !== '.' && (r.isNew ? !f.bound : f.edit && v.may.update.ok);
    const what = r => String(Object.values(r.values).find(x => x != null && x !== '') ?? 'the new row');
    return (
        <>
            {spec.search && <input className="search" type="search" placeholder="Search" value={term} onChange={e => setTerm(e.target.value)} aria-label={`Search ${spec.title ?? name}`} />}
            {rows.length ? (
                // wider than its panel (its columns' widths, or contents that do not wrap): scrolled sideways
                <div className="table-scroll" role="region" aria-label={`${spec.title ?? name} table`} tabIndex={0}>
                <table className={cols?.widths ? 'fixed' : undefined}
                    style={cols?.widths ? { width: shown.reduce((n, f) => n + (f.width ?? 120), changes ? 30 : 0) } : undefined}>
                    <thead><tr>{shown.map(f => (
                        <th key={f.field} style={f.width ? { width: f.width } : undefined} draggable={!!setCols} data-col={f.field}
                            className={dragging === f.field ? 'dragging' : undefined} title="Click to sort, drag to move this column"
                            aria-sort={sort?.field === f.field ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                            onClick={e => { if (setCols && !resizing.current && !e.target.closest('.col-resize')) sortBy(f.field); }}
                            onDragStart={e => { if (resizing.current) { e.preventDefault(); return; } e.stopPropagation(); e.dataTransfer.setData('text/x-column', f.field); e.dataTransfer.effectAllowed = 'move'; setDragging(f.field); }}
                            onDragEnd={() => setDragging(null)}
                            onDragOver={e => { if ([...e.dataTransfer.types].includes('text/x-column')) { e.preventDefault(); e.currentTarget.classList.add('col-drop'); } }}
                            onDragLeave={e => e.currentTarget.classList.remove('col-drop')}
                            onDrop={e => { e.currentTarget.classList.remove('col-drop'); const from = e.dataTransfer.getData('text/x-column'); if (from && from !== f.field) { e.preventDefault(); e.stopPropagation(); move(from, f.field); } }}>
                            {f.label}{sort?.field === f.field && <span className="sort-mark">{sort.dir === 'asc' ? ' ▲' : ' ▼'}</span>}
                            {setCols && <span className="col-resize" title="Drag to make it wider or narrower" draggable={false}
                                onMouseDown={e => { e.preventDefault(); e.stopPropagation(); }} onDragStart={e => { e.preventDefault(); e.stopPropagation(); }}
                                onPointerDown={e => widen(f.field, e)} />}
                        </th>
                    ))}{changes && <th className="row-ops" aria-label="Remove" />}</tr></thead>
                    <tbody>
                        {rows.map(r => (
                            <tr key={r.key} className={[r.chosen && 'chosen', r.isNew && 'new', r.removed && 'removed'].filter(Boolean).join(' ')} aria-selected={r.chosen}
                                onClick={spec.chooses && !r.removed ? () => page.choose(spec.chooses, r.key) : undefined} style={spec.chooses ? { cursor: 'pointer' } : undefined}>
                                {shown.map(f => <td key={f.field}>{editable(r, f) && !r.removed
                                    ? <Input f={f} value={r.values[f.field]} onChange={x => page.edit(name, r.key, f.field, x)} />
                                    : <Field f={f} value={r.values[f.field]} />}</td>)}
                                {changes && <td className="row-ops">{r.removed
                                    ? <button className="quiet" aria-label={`Keep ${what(r)}`} title="Keep it" onClick={e => { e.stopPropagation(); page.restore(name, r.key); }}>↺</button>
                                    : (v.may.remove.ok || r.isNew) && <button className="quiet x" aria-label={`Remove ${what(r)}`} title={r.isNew ? 'Drop this new row' : 'Remove (when the page is saved)'}
                                        onClick={e => { e.stopPropagation(); page.remove(name, r.key); }}>✕</button>}</td>}
                            </tr>
                        ))}
                    </tbody>
                </table>
                </div>
            ) : <p className="empty">{term ? `Nothing matches “${term}”.` : 'None.'}</p>}
            {v.may.add.ok && <AddRow page={page} name={name} v={v} />}
        </>
    );
}

/** A list's way to add: an item typed in (a record's items), or a new row to fill in. */
function AddRow({ page, name, v }) {
    const [item, setItem] = useState('');
    const noun = v.entity.replace(/-/g, ' ');
    if (v.each) return (
        <form className="add-row" onSubmit={e => { e.preventDefault(); if (item.trim() && page.add(name, { '.': item.trim() }) !== undefined) setItem(''); }}>
            <input value={item} onChange={e => setItem(e.target.value)} placeholder={`A ${noun}`} aria-label={`New ${noun}`} />
            <button disabled={!item.trim()}>+ Add</button>
        </form>
    );
    return <div className="add-row"><button className="quiet" onClick={() => page.add(name)}>+ Add {noun}</button></div>;
}

/** A field to edit, by its property's control: a choice of its values, a date, a number, a box, text. */
export function Input({ f, value, onChange }) {
    const common = { 'aria-label': f.label, onClick: e => e.stopPropagation() };
    if (f.values) return <select {...common} value={value ?? ''} onChange={e => onChange(e.target.value)}>{f.values.map(s => <option key={s}>{s}</option>)}</select>;
    if (f.options) {                                          // a link: one of the other entity's records
        // A choice is its value, or { value, label } (a record's id, shown by its name).
        const choices = f.options.map(o => typeof o === 'object' ? o : { value: o, label: o });
        if (value && !choices.some(o => o.value === String(value))) choices.unshift({ value: String(value), label: String(value) });
        return (
            <select {...common} value={value ?? ''} onChange={e => onChange(e.target.value)}>
                <option value="">— choose —</option>
                {choices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
        );
    }
    switch (f.control) {
        case 'checkbox': return <input {...common} type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} />;
        case 'number': return <input {...common} type="number" value={value ?? ''} onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
        case 'date': return <input {...common} type="date" value={value ?? ''} onChange={e => onChange(e.target.value)} />;
        case 'contact': return <input {...common} type="email" value={value ?? ''} onChange={e => onChange(e.target.value)} />;
        default: return <input {...common} type="text" value={value ?? ''} onChange={e => onChange(e.target.value)} />;
    }
}

/** A list's Columns, for its … menu: each shown or not (one always), and the page's columns and widths again. */
export function ColumnsMenu({ fields, cols, setCols }) {
    const hidden = cols?.hidden ?? [];
    return (
        <div className="pm-cols">
            <b>Columns</b>
            {fields.map(f => (
                <label key={f.field}><input type="checkbox" checked={!hidden.includes(f.field)} disabled={!hidden.includes(f.field) && hidden.length >= fields.length - 1}
                    onChange={e => setCols({ ...cols, hidden: e.target.checked ? hidden.filter(x => x !== f.field) : [...hidden, f.field] })} /> {f.label}</label>
            ))}
            <button role="menuitem" onClick={() => setCols(null)}>Default columns and widths</button>
        </div>
    );
}

export function Detail({ page, name, model }) {
    const v = page.view(name);
    const [status, setStatus] = useState('');
    useEffect(() => { setStatus(''); }, [v.key]);
    if (!v.record) return <p className="empty">Nothing chosen.</p>;
    const statusField = v.fields.find(f => f.values);
    const kind = op => Object.values(model.entities).flatMap(e => e.operations).find(o => o.id === op)?.kind;
    const heading = v.fields.find(f => f.control === 'title');
    const editable = f => v.isNew ? !f.bound : f.edit && v.may.update.ok;
    const readOnly = !v.isNew && v.fields.some(f => f.edit) && !v.may.update.ok;
    return (
        <>
            {heading && <h3>{v.record[heading.field] || `New ${v.entity.replace(/-/g, ' ')}`}{v.isNew && <mark className="new-mark">new</mark>}</h3>}
            {readOnly && <p className="why" role="note">Read only: {v.may.update.why}</p>}
            <dl>
                {v.fields.map(f => (
                    <div key={f.field}>
                        <dt>{f.label}</dt>
                        <dd>{editable(f)
                            ? <Input f={f} value={v.record[f.field]} onChange={x => page.edit(name, v.key, f.field, x)} />
                            : <Field f={f} value={v.record[f.field]} />}</dd>
                    </div>
                ))}
            </dl>
            <div className="actions">
                {v.isNew && <button className="quiet" onClick={() => page.remove(name, v.key)}>Drop this new one</button>}
                {!v.isNew && v.may.remove.ok && <button className="quiet" onClick={() => page.remove(name, v.key)}>Remove</button>}
                {!v.isNew && v.actions.map(op => {
                    if (op.endsWith('.update-status') && statusField) return (
                        <span key={op} className="op">
                            <select aria-label="New status" value={status} onChange={e => setStatus(e.target.value)}>
                                <option value="">Change status…</option>
                                {statusField.values.filter(s => s !== v.record[statusField.field]).map(s => <option key={s}>{s}</option>)}
                            </select>
                            <button disabled={!status || page.busy} onClick={() => page.run(op, { id: v.key, status }, `Status: ${status}`)}>Apply</button>
                        </span>
                    );
                    return <button key={op} disabled={page.busy} title={`${op} (${kind(op)})`} onClick={() => page.run(op, { id: v.key })}>{label(op)}</button>;
                })}
            </div>
        </>
    );
}

const label = op => { const s = op.split('.').pop().replace(/-/g, ' '); return s[0].toUpperCase() + s.slice(1); };
/** A dashboard's measures: each a tile with its value, and its largest groups when it is by a field. */
export function MeasuresPanel({ page, name }) {
    const v = page.view(name);
    const show = x => (x === null || x === undefined ? '—' : x);
    return (
        <div className="measures">
            {v.measures.map(m => (
                <article key={m.title} className="measure">
                    <h3>{m.title}</h3>
                    <p className="measure-value">{show(m.value)}</p>
                    {m.groups?.length ? (
                        <ul className="measure-groups">
                            {m.groups.slice(0, 5).map(g => <li key={g.key}><span>{g.label || '—'}</span> <b>{show(g.value)}</b></li>)}
                        </ul>
                    ) : null}
                </article>
            ))}
        </div>
    );
}

export const PANELS = { List, Detail, Measures: MeasuresPanel };
