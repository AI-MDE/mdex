// The generic panels. Each draws what the orchestrator's view() gives it: no fetch, no knowledge of the entity.
import { Ref } from './Ref.jsx';
import { useEffect, useRef, useState } from 'react';
import { Field } from './Field.jsx';
import { TreePanel } from './TreePanel.jsx';
import { Extensions } from '../extensions.js';
import { FilterCriteria } from '../orchestrator.js';
import { RecordThreads } from './Share.jsx';     // a record's notes, under its details

/** A list's columns as this person set them (OWF: chosen, moved, resized): { order, hidden, widths }, over the page's. */
export function columnsOf(fields, cols) {
    const byField = Object.fromEntries(fields.map(f => [f.field, f]));
    const order = [...(cols?.order ?? []).filter(k => byField[k]), ...fields.map(f => f.field).filter(k => !(cols?.order ?? []).includes(k))];
    return order.filter(k => !(cols?.hidden ?? []).includes(k)).map(k => ({ ...byField[k], width: cols?.widths?.[k] }));
}

export function List({ page, name, spec, model, cols, setCols }) {
    const [term, setTerm] = useState('');
    const [dragging, setDragging] = useState(null);
    const resizing = useRef(false);
    // a header clicked: sorted by it, again the other way, a third time as the page has it. The page sorts (the
    // orchestrator), so that a list read a page at a time is sorted before it is cut, or by its source.
    const sort = cols?.sort;
    const v = page.view(name, term, sort ?? null);
    const shown = columnsOf(v.fields, cols);
    const sortBy = field => setCols?.({ ...cols, sort: sort?.field !== field ? { field, dir: 'asc' } : sort.dir === 'asc' ? { field, dir: 'desc' } : undefined });
    const rows = v.rows;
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
    // each row's own rights when the application decides per record (authorize), else the panel's
    const mayOn = (r, kind) => r.may?.[kind] ?? v.may[kind].ok;
    const changes = v.may.remove.ok || rows.some(r => r.isNew);
    const editable = (r, f) => f.field !== '.' && !f.system && (r.isNew ? !f.bound : f.edit && mayOn(r, 'update'));
    const what = r => String(Object.values(r.values).find(x => x != null && x !== '') ?? 'the new row');
    // List hooks (pages-extensions.md, core 1): operations above the list and on each row; one with inputs opens its form
    const [asking, setAsking] = useState(null);          // { op, id }: an operation whose form is open
    const rowOps = rows.some(r => r.actions?.length);
    const act = (op, id) => (page.form?.(op, id) ? setAsking(a => (a?.op === op && a.id === id ? null : { op, id })) : page.run(op, id != null ? { id } : {}));
    return (
        <>
            {v.toolbar?.length > 0 && <div className="list-toolbar" role="toolbar" aria-label={`${spec.title ?? name} actions`}>
                {v.toolbar.map(op => <button key={op} disabled={page.busy} onClick={() => act(op, null)}>{opTitle(op, model)}{page.form?.(op) ? '…' : ''}</button>)}
            </div>}
            {asking && <OperationForm key={`${asking.op}:${asking.id}`} page={page} op={asking.op} id={asking.id} onDone={() => setAsking(null)} />}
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
                    ))}{v.reorder && <th className="row-move" aria-label="Order" />}{rowOps && <th className="row-actions" aria-label="Actions" />}{changes && <th className="row-ops" aria-label="Remove" />}</tr></thead>
                    <tbody>
                        {rows.map((r, i) => (
                            <tr key={r.key} className={[r.chosen && 'chosen', r.isNew && 'new', r.removed && 'removed'].filter(Boolean).join(' ')} aria-selected={r.chosen}
                                onClick={spec.chooses && !r.removed ? () => page.choose(spec.chooses, r.key) : undefined} style={spec.chooses ? { cursor: 'pointer' } : undefined}>
                                {shown.map(f => <td key={f.field}>{editable(r, f) && !r.removed
                                    ? <Input f={f} value={r.values[f.field]} record={r.values} onChange={x => page.edit(name, r.key, f.field, x)} />
                                    : <Field f={f} value={r.values[f.field]} record={r.values} />}</td>)}
                                {v.reorder && <td className="row-move">{!r.isNew && !r.removed && <>
                                    <button className="quiet" aria-label={`Move ${what(r)} up`} title="Move up (kept when the page is saved)" disabled={page.busy || i === 0}
                                        onClick={e => { e.stopPropagation(); page.move(name, r.key, -1); }}>↑</button>
                                    <button className="quiet" aria-label={`Move ${what(r)} down`} title="Move down (kept when the page is saved)" disabled={page.busy || i === rows.length - 1}
                                        onClick={e => { e.stopPropagation(); page.move(name, r.key, 1); }}>↓</button></>}</td>}
                                {rowOps && <td className="row-actions">{(r.actions ?? []).map(op => <button key={op} className="quiet" disabled={page.busy}
                                    aria-label={`${opTitle(op, model)} ${what(r)}`} onClick={e => { e.stopPropagation(); act(op, r.key); }}>{opTitle(op, model)}{page.form?.(op, r.key) ? '…' : ''}</button>)}</td>}
                                {changes && <td className="row-ops">{r.removed
                                    ? <button className="quiet" aria-label={`Keep ${what(r)}`} title="Keep it" onClick={e => { e.stopPropagation(); page.restore(name, r.key); }}>↺</button>
                                    : (mayOn(r, 'remove') || r.isNew) && <button className="quiet x" aria-label={`Remove ${what(r)}`} title={r.isNew ? 'Drop this new row' : 'Remove (when the page is saved)'}
                                        onClick={e => { e.stopPropagation(); page.remove(name, r.key); }}>✕</button>}</td>}
                            </tr>
                        ))}
                    </tbody>
                </table>
                </div>
            ) : <p className={v.paging?.loading ? 'loading' : v.paging?.error ? 'error' : 'empty'}>{v.paging?.loading ? 'Reading…' : v.paging?.error || (term ? `Nothing matches “${term}”.` : v.empty ?? 'None.')}{!v.paging?.loading && v.paging?.error && <> <Ref id={v.paging.errorId} /></>}</p>}
            {v.paging && <Pager page={page} name={name} paging={v.paging} shown={rows.filter(r => !r.isNew).length} />}
            {v.may.add.ok && <AddRow page={page} name={name} v={v} />}
        </>
    );
}

/** A list read a page at a time (read: { pageSize }): where it is, and the way to the first, previous, next and last. */
function Pager({ page, name, paging, shown }) {
    const { offset, size, total, loading } = paging;
    const last = total == null ? null : Math.max(0, Math.floor((total - 1) / size) * size);
    const more = paging.more ?? (total == null ? shown >= size : offset + size < total);
    if (!loading && offset === 0 && !more) return null;                 // all of it on one page
    const go = to => page.pageTo(name, to);
    const upTo = offset + Math.max(shown, 0);
    return (
        <nav className="pager" aria-label={`Pages of ${name}`}>
            <button className="quiet" aria-label="First page" disabled={offset === 0 || loading} onClick={() => go(0)}>«</button>
            <button className="quiet" aria-label="Previous page" disabled={offset === 0 || loading} onClick={() => go(offset - size)}>‹</button>
            <span className="where" aria-live="polite">{loading ? 'Reading…' : shown ? `${offset + 1}–${upTo}${total != null ? ` of ${total}` : ''}` : `none of ${total ?? 0}`}</span>
            <button className="quiet" aria-label="Next page" disabled={!more || loading} onClick={() => go(offset + size)}>›</button>
            {last != null && <button className="quiet" aria-label="Last page" disabled={!more || loading} onClick={() => go(last)}>»</button>}
        </nav>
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
export function Input({ f, value, onChange, record }) {
    // a control an application registered: its Editor, or shown read only when it has none
    const own = Extensions.shared.control(f.control);
    if (own && !own.builtIn) return own.Editor ? <own.Editor f={f} value={value} onChange={onChange} record={record} /> : <Field f={f} value={value} record={record} />;
    return <BuiltInInput f={f} value={value} onChange={onChange} />;
}
function BuiltInInput({ f, value, onChange }) {
    const common = { 'aria-label': f.label, onClick: e => e.stopPropagation() };
    if (f.values) return <select {...common} value={value ?? ''} onChange={e => onChange(e.target.value)}>{(f.choices ?? f.values.map(v => ({ value: v, label: v }))).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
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
    const [asking, setAsking] = useState(null);          // an operation whose form is open
    useEffect(() => { setStatus(''); setAsking(null); }, [v.key]);
    if (!v.record) return <p className="empty">Nothing chosen.</p>;
    const statusField = v.fields.find(f => f.values);
    const kind = op => Object.values(model.entities).flatMap(e => e.operations).find(o => o.id === op)?.kind;
    const heading = v.fields.find(f => f.control === 'title');
    // A system field (a generated key, an audit time, a version) is never a person's to set, on a new record either.
    const editable = f => !f.system && (v.isNew ? !f.bound : f.edit && v.may.update.ok);
    const readOnly = !v.isNew && v.fields.some(f => f.edit) && !v.may.update.ok;
    return (
        <>
            {heading && <h3>{v.record[heading.field] || `New ${v.entity.replace(/-/g, ' ')}`}{v.isNew && <mark className="new-mark">new</mark>}</h3>}
            {readOnly && <p className="why" role="note">Read only: {v.may.update.why}</p>}
            <dl>
                {v.fields.map(f => (
                    <div key={f.field} className={f.system ? 'system' : undefined}>
                        <dt>{f.label}{f.system && <span className="lock" title="Set by the system" aria-label="Set by the system">🔒</span>}</dt>
                        <dd>{editable(f)
                            ? <Input f={f} value={v.record[f.field]} record={v.record} onChange={x => page.edit(name, v.key, f.field, x)} />
                            : f.system && v.isNew && (v.record[f.field] === undefined || v.record[f.field] === '')
                                ? <span className="system-pending">set when saved</span>
                                : <Field f={f} value={v.record[f.field]} record={v.record} />}</dd>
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
                    // an operation that asks for input opens its form; one that asks for none is run
                    const form = page.form?.(op, v.key);
                    return <button key={op} disabled={page.busy} aria-expanded={form ? asking === op : undefined} title={`${op} (${kind(op)})`}
                        onClick={() => (form ? setAsking(asking === op ? null : op) : page.run(op, { id: v.key }))}>{form?.title ?? opTitle(op, model)}{form ? '…' : ''}</button>;
                })}
            </div>
            {asking && <OperationForm page={page} op={asking} id={v.key} record={v.record} onDone={() => setAsking(null)} />}
            {!v.isNew && <RecordThreads entity={v.entity} id={v.key} />}
        </>
    );
}

/** An operation's form (pages-extensions.md, core 2c): its inputs, each by its control; checked before it is sent,
 *  what is wrong said beside it; the application's own form instead when it registered one (Extensions … forms). */
export function OperationForm({ page, op, id, record, onDone }) {
    const form = page.form(op, id);
    const [values, setValues] = useState(() => Object.fromEntries((form?.fields ?? []).map(f => [f.name, f.value ?? ''])));
    const [problems, setProblems] = useState([]);
    if (!form) return null;
    const submit = async given => {
        const args = { ...(given ?? values) };
        const wrong = page.checkInput(op, args);
        setProblems(wrong);
        if (wrong.length) return false;
        const done = await page.run(op, id != null ? { id, ...args } : args, `${form.title}: done`);
        if (done) onDone();
        return done;
    };
    const Own = Extensions.shared.form(op)?.Component;
    if (Own) return <div className="op-form" role="dialog" aria-label={form.title}><Own page={page} form={form} record={record} submit={submit} cancel={onDone} /></div>;
    return (
        <form className="op-form" role="dialog" aria-label={form.title} onSubmit={e => { e.preventDefault(); submit(); }}>
            <b>{form.title}</b>
            <dl>
                {form.fields.map(f => (
                    <div key={f.name}>
                        <dt>{f.label}{f.required && <span className="required" aria-hidden="true"> *</span>}</dt>
                        <dd><Input f={f} value={values[f.name]} onChange={x => setValues(s => ({ ...s, [f.name]: x }))} /></dd>
                    </div>
                ))}
            </dl>
            {problems.length > 0 && <ul className="problems" role="alert">{problems.map(x => <li key={x}>{x}</li>)}</ul>}
            <div className="actions">
                <button type="submit" disabled={page.busy}>{form.title}</button>
                <button type="button" className="quiet" onClick={onDone}>Cancel</button>
            </div>
        </form>
    );
}

// an operation's title: the model's, else its name
// An operation's label: its business name as the model gives it (the requirements' bold name, the design's title);
// none written, its identifier, never words made from it.
const opTitle = (op, model) => Object.values(model?.entities ?? {}).flatMap(e => e.operations ?? []).find(o => o.id === op)?.title ?? label(op);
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

// A Filter panel (pages-by-convention.md#search-and-filters; pages-extensions.md, search 1): a quick search, its
// criteria, and More (any field, an operator, a value), each narrowing the panels it applies to. A choice (an enum, a
// status, a reference) is picked from its values, "All" being none, or ticked as chips (several at once); a date or a
// number is typed, from or to; anything else is text it contains. What is set shows as chips with ×; all of it is in
// the address; Clear empties it.
const OP_WORD = { from: 'from', to: 'to', contains: 'contains', in: 'one of' };
const OPS_FOR = { date: ['from', 'to', 'equals'], number: ['from', 'to', 'equals'], text: ['contains', 'equals'] };
const choiceOf = f => {
    if (f.control === 'checkbox') return [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }];
    const list = f.options ?? (f.op === 'equals' || f.op === 'in' || !f.op ? f.values : null);
    return list ? list.map(o => (typeof o === 'object' ? o : { value: o, label: o })) : null;
};
const labelOf = (f, value) => choiceOf(f)?.find(o => o.value === value)?.label ?? value;
export function FilterPanel({ page, name }) {
    const v = page.view(name);
    const [adding, setAdding] = useState(null);                  // More: the criterion being made { field, op, value }
    const setMore = list => page.filter(v.more.name, FilterCriteria.format(list));
    const moreField = f => v.more?.fields.find(x => x.field === f);
    const opsFor = f => (choiceOf(f) ? ['equals'] : OPS_FOR[f?.control] ?? OPS_FOR.text);
    const chips = [
        ...(v.search?.value ? [{ key: 'q', text: `“${v.search.value}”`, drop: () => page.filter(v.search.name, '') }] : []),
        ...v.filters.filter(f => f.value !== '' && !f.chips).map(f => ({ key: f.name, text: `${f.label}${OP_WORD[f.op] ? ` ${OP_WORD[f.op]}` : ':'} ${labelOf(f, f.value)}`, drop: () => page.filter(f.name, '') })),
        ...(v.more?.criteria ?? []).map((c, i) => {
            const f = moreField(c.field);
            return { key: `more-${i}`, text: `${f?.label ?? c.field} ${OP_WORD[c.op] ?? 'is'} ${labelOf(f ?? {}, c.value)}`, drop: () => setMore(v.more.criteria.filter((_, j) => j !== i)) };
        }),
    ];
    return (
        <form className="filters" role="search" aria-label={`Filter ${v.entity}`} onSubmit={e => e.preventDefault()}>
            <div className="filter-row">
                {v.search && <input className="quick-search" type="search" aria-label="Search" placeholder="Search…" value={v.search.value}
                    onChange={e => page.filter(v.search.name, e.target.value)} />}
                {v.filters.map(f => {
                    const options = choiceOf(f), label = `${f.label}${OP_WORD[f.op] && !f.chips ? ` ${OP_WORD[f.op]}` : ''}`;
                    const set = x => page.filter(f.name, x);
                    if (f.chips && options) {
                        const on = String(f.value).split(',').filter(Boolean);
                        const flip = x => set((on.includes(x) ? on.filter(y => y !== x) : [...on, x]).join(','));
                        return (
                            <div key={f.name} className="filter chips" role="group" aria-label={f.label}>
                                <span>{f.label}</span>
                                {options.map(o => <button type="button" key={o.value} className={on.includes(o.value) ? 'chip on' : 'chip'} aria-pressed={on.includes(o.value)} onClick={() => flip(o.value)}>{o.label}</button>)}
                            </div>
                        );
                    }
                    return (
                        <label key={f.name} className={f.value !== '' ? 'filter set' : 'filter'}>
                            <span>{label}</span>
                            {options
                                ? <select aria-label={label} value={f.value} onChange={e => set(e.target.value)}>
                                    <option value="">All</option>
                                    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                </select>
                                : <input aria-label={label} type={f.control === 'date' ? 'date' : f.control === 'number' ? 'number' : 'search'} value={f.value}
                                    placeholder={f.op === 'in' ? 'a, b, c' : ''} onChange={e => set(e.target.value)} />}
                        </label>
                    );
                })}
                {v.more && !adding && <button type="button" className="quiet more" aria-haspopup="true" onClick={() => setAdding({ field: '', op: 'equals', value: '' })}>More ▾</button>}
                {v.active > 0 && <button type="button" className="quiet" onClick={() => page.clearFilters(name)}>Clear{v.active > 1 ? ` (${v.active})` : ''}</button>}
            </div>
            {adding && (() => {
                const f = moreField(adding.field), options = f && choiceOf(f), ops = f ? opsFor(f) : [];
                const add = () => { setMore([...(v.more.criteria ?? []), adding]); setAdding(null); };
                return (
                    <div className="filter-more" role="group" aria-label="Add a filter">
                        <select aria-label="Field" value={adding.field} onChange={e => { const g = moreField(e.target.value); setAdding({ field: e.target.value, op: g ? opsFor(g)[0] : 'equals', value: '' }); }}>
                            <option value="">Field…</option>
                            {v.more.fields.map(x => <option key={x.field} value={x.field}>{x.label}</option>)}
                        </select>
                        {f && ops.length > 1 && <select aria-label="Operator" value={adding.op} onChange={e => setAdding({ ...adding, op: e.target.value })}>
                            {ops.map(o => <option key={o} value={o}>{OP_WORD[o] ?? 'is'}</option>)}
                        </select>}
                        {f && (options
                            ? <select aria-label="Value" value={adding.value} onChange={e => setAdding({ ...adding, value: e.target.value })}>
                                <option value="">Choose…</option>
                                {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                            : <input aria-label="Value" autoFocus type={f.control === 'date' ? 'date' : f.control === 'number' ? 'number' : 'text'} value={adding.value}
                                onChange={e => setAdding({ ...adding, value: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && adding.value !== '') add(); }} />)}
                        <button type="button" disabled={!f || adding.value === ''} onClick={add}>Add</button>
                        <button type="button" className="quiet" onClick={() => setAdding(null)}>Cancel</button>
                    </div>
                );
            })()}
            {chips.length > 0 && (
                <ul className="filter-chips" aria-label="Filters set">
                    {chips.map(c => <li key={c.key} className="chip on">{c.text} <button type="button" className="quiet x" aria-label={`Remove ${c.text}`} onClick={c.drop}>×</button></li>)}
                </ul>
            )}
        </form>
    );
}

// A chart (Chart): the panel's records by a field, how many or the total of a number, as bars or a pie. The person
// switches between them (remembered in this browser, per panel); the page says which it opens as (`display`). Bars
// are one hue (each named and valued: colour tells nothing there); a pie's slices take the categorical hues in a
// fixed order, by the group's place in its field, never its rank, with a legend that names and values each, so
// nothing is told by colour alone. Past 8 groups the smallest are one slice, Other, in grey.
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const OTHER = '#b5b5b5';
const DISPLAY_KEY = name => `pages:chart:${name}`;
export function ChartPanel({ page, name }) {
    const v = page.view(name);
    const [display, setDisplay] = useState(() => { try { return localStorage.getItem(DISPLAY_KEY(name)) || v.display; } catch { return v.display; } });
    const choose = d => { setDisplay(d); try { localStorage.setItem(DISPLAY_KEY(name), d); } catch { /* private mode: for this visit only */ } };
    const fmt = n => (Number.isInteger(n) ? n : Math.round(n * 100) / 100).toLocaleString();
    const pct = n => (v.total ? `${Math.round((n / v.total) * 100)}%` : '');
    const colour = g => (g.other ? OTHER : SERIES[g.slot % SERIES.length]);
    return (
        <div className="chart">
            <div className="chart-head">
                <span className="chart-what">{v.measure} by {v.by}: <b>{fmt(v.total)}</b></span>
                <span className="chart-switch" role="group" aria-label="Show as">
                    {[['bar', 'Bar'], ['pie', 'Pie']].map(([d, l]) => <button key={d} type="button" className={display === d ? 'chip on' : 'chip'} aria-pressed={display === d} onClick={() => choose(d)}>{l}</button>)}
                </span>
            </div>
            {!v.groups.length ? <p className="empty">None.</p> : display === 'pie' ? <Pie v={v} colour={colour} fmt={fmt} pct={pct} /> : (
                <ul className="chart-bars" aria-label={`${v.measure} by ${v.by}`}>
                    {v.groups.map(g => (
                        <li key={g.key} title={`${g.label}: ${fmt(g.value)} (${pct(g.value)})`}>
                            <span className="chart-label">{g.label}</span>
                            <span className="chart-track"><span className="chart-bar" style={{ width: `${Math.max(v.groups[0].value ? (g.value / Math.max(...v.groups.map(x => x.value))) * 100 : 0, g.value ? 1 : 0)}%`, background: g.other ? OTHER : SERIES[0] }} /></span>
                            <span className="chart-value">{fmt(g.value)}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function Pie({ v, colour, fmt, pct }) {
    const [hover, setHover] = useState(null);
    const r = 70, c = 80, sum = v.groups.reduce((n, g) => n + g.value, 0) || 1;
    let at = -Math.PI / 2;
    const slices = v.groups.filter(g => g.value > 0).map(g => {
        const a = (g.value / sum) * Math.PI * 2, from = at; at += a;
        const p = t => `${c + r * Math.cos(t)} ${c + r * Math.sin(t)}`;
        const d = a >= Math.PI * 2 - 1e-6 ? `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c - 0.01} ${c - r} Z` : `M ${c} ${c} L ${p(from)} A ${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${p(at)} Z`;
        return { g, d };
    });
    return (
        <div className="chart-pie">
            <svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label={`${v.measure} by ${v.by}`}>
                {slices.map(({ g, d }) => (
                    <path key={g.key} d={d} fill={colour(g)} stroke="#fff" strokeWidth="2" opacity={hover && hover !== g.key ? 0.45 : 1}
                        onMouseEnter={() => setHover(g.key)} onMouseLeave={() => setHover(null)}>
                        <title>{`${g.label}: ${fmt(g.value)} (${pct(g.value)})`}</title>
                    </path>
                ))}
            </svg>
            <ul className="chart-legend">
                {v.groups.map(g => (
                    <li key={g.key} className={hover === g.key ? 'on' : undefined} onMouseEnter={() => setHover(g.key)} onMouseLeave={() => setHover(null)}>
                        <span className="chart-swatch" style={{ background: colour(g) }} />
                        <span className="chart-label">{g.label}</span>
                        <span className="chart-value">{fmt(g.value)}</span>
                        <span className="chart-pct">{pct(g.value)}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

// The built-in types' components, in the registry (extensions.js) beside any an application adds.
for (const [type, Component] of Object.entries({ List, Tree: TreePanel, Detail, Measures: MeasuresPanel, Filter: FilterPanel, Chart: ChartPanel })) Extensions.shared.implement(type, Component);
// the built-in controls' View and Editor, so that an application's panel can draw any field as the framework does
for (const name of Extensions.shared.controls()) if (Extensions.shared.control(name).builtIn)
    Extensions.shared.implementControl(name, { View: ({ f, value }) => <Field f={{ ...f, control: name }} value={value} />, Editor: ({ f, value, onChange }) => <Input f={{ ...f, control: name }} value={value} onChange={onChange} /> });
/** A panel type's component: a built-in or a registered one. */
export const panelComponent = type => Extensions.shared.panel(type)?.Component;
