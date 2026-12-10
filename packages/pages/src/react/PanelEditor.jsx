// A panel's own design (docs/panels.md): what it shows (List or Detail), of which entity, from which of the page data's
// lists and which of its records (where, each), its fields and which may be edited, what it chooses, and the operations
// that save its changes. Every choice is offered from the model and the page data, so a panel is made by choosing, not
// typing; the page's check runs on every change and the panel is drawn live beside it while it has no problems.
import { Extensions } from '../extensions.js';
import { controlFor } from '../controls.js';
import { FILTER_OPS } from '../orchestrator.js';

const OP_LABEL = { equals: 'is', contains: 'contains', from: 'from', to: 'to', in: 'is one of' };

const camel = s => s.toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c) => c.toUpperCase());
// the data field a property is likely kept in: the same name, or one that ends with its last word
export function guessField(property, fields) {
    const c = camel(property), last = c.replace(/^.*?([A-Z][a-z0-9]*)$/, '$1').toLowerCase();
    return fields.find(f => f.toLowerCase() === c.toLowerCase()) ?? fields.find(f => f.toLowerCase().endsWith(last)) ?? fields.find(f => f.toLowerCase().includes(last)) ?? fields[0] ?? '';
}

// one kind of choice; outside the editor, so what is typed in it is not drawn afresh on every change
const Section = ({ title, children }) => <section><h4>{title}</h4><div className="opts">{children}</div></section>;

export function PanelEditor({ name, spec, page, model, shape, panels = {}, may, problems, onChange, onPick, onClose }) {
    const set = (patch, said) => onChange({ ...spec, ...patch }, said);
    const entity = model.entities[spec.entity];
    const data = shape[spec.from] ?? { fields: [], lists: [] };
    const fields = spec.each ? ['.'] : data.fields;
    const select = spec.select ?? [];
    const where = Object.entries(spec.where ?? {});
    const tokens = Object.entries(page.context ?? {}).flatMap(([c, x]) => [`{${c}}`, ...(shape[x.from]?.fields ?? []).filter(f => f !== 'id').map(f => `{${c}.${f}}`)]);
    const ops = [...new Set([spec.entity, ...(spec.each ? Object.values(page.context ?? {}).map(c => c.entity) : [])])]
        .flatMap(e => model.entities[e]?.operations ?? []).map(o => o.id);
    const setSelect = (i, patch) => set({ select: select.map((s, j) => j === i ? { ...s, ...patch } : s) });
    const moveSelect = (i, by) => { const x = [...select]; x.splice(i + by, 0, x.splice(i, 1)[0]); set({ select: x }); };
    const Right = ({ kind }) => !spec[kind] || !may ? null : may?.[kind]?.ok
        ? <span className="ok" title="Your roles may">✓</span> : <span className="no" title={may?.[kind]?.why}>✗ {may?.[kind]?.why}</span>;

    return (
        <aside className="cell-options panel-editor" aria-label="Panel editor" onClick={e => e.stopPropagation()}>
            <header>
                <label><b>Panel</b> <select aria-label="Panel to edit" value={name} onChange={e => onPick?.(e.target.value)}>
                    {Object.keys(panels).map(n => <option key={n} value={n}>{panels[n].title ?? n}</option>)}
                </select></label>
                <button className="x" aria-label="Close the panel editor" onClick={onClose}>✕</button>
            </header>

            <Section title="What it is">
                <label>Title <input aria-label="Title" value={spec.title ?? ''} onChange={e => set({ title: e.target.value || undefined })} /></label>
                <label>Shows <select aria-label="Shows" value={spec.type} onChange={e => set({ type: e.target.value, ...(e.target.value === 'Detail' ? { chooses: undefined, search: undefined } : {}), ...(e.target.value === 'Filter' ? { filters: spec.filters ?? [], select: undefined, chooses: undefined, search: undefined } : { filters: undefined, applies: undefined }) }, `Shows: ${e.target.value}`)}>
                    {Extensions.shared.panelTypes().map(t => <option key={t} value={t}>{Extensions.shared.panel(t).title ?? t}</option>)}
                </select></label>
                <label>Entity <select aria-label="Entity" value={spec.entity} onChange={e => set({ entity: e.target.value, select: [], update: undefined, add: undefined, remove: undefined, operations: undefined,
                    // its records, where the page data has them under its name; a registered type's options start again
                    ...(shape[e.target.value] ? { from: e.target.value, each: undefined, where: undefined } : {}),
                    ...Object.fromEntries((Extensions.shared.panel(spec.type)?.options ?? []).map(o => [o.name, undefined])) }, `Entity: ${e.target.value}`)}>
                    {Object.keys(model.entities).map(k => <option key={k} value={k}>{model.entities[k].name ?? k}</option>)}
                </select></label>
            </Section>

            {spec.type === 'Filter' && <FilterOptions spec={spec} set={set} entity={entity} panels={panels} name={name} />}

            {(Extensions.shared.panel(spec.type)?.options ?? []).length > 0 && entity && (
                <TypeOptions type={Extensions.shared.panel(spec.type)} spec={spec} set={set} entity={entity} fields={fields} />
            )}

            {spec.type !== 'Filter' && <>
            <Section title="Its data">
                <label>From <select aria-label="From" value={spec.from} onChange={e => set({ from: e.target.value, each: undefined, where: undefined, select: [] }, `From ${e.target.value}`)}>
                    {Object.keys(shape).map(k => <option key={k} value={k}>{k}</option>)}
                </select></label>
                {data.lists.length > 0 && (
                    <label>Items of <select aria-label="Items of" value={spec.each ?? ''} onChange={e => set({ each: e.target.value || undefined, select: [] }, e.target.value ? `The items of ${e.target.value}` : 'Its records')}>
                        <option value="">— its records —</option>
                        {data.lists.map(f => <option key={f} value={f}>{f}</option>)}
                    </select></label>
                )}
                <div className="where">
                    <span className="sub">Which records</span>
                    {where.length === 0 && <span className="hint">all of them</span>}
                    {where.map(([f, v], i) => (
                        <div key={i} className="cond">
                            <select aria-label={`Condition ${i + 1} field`} value={f} onChange={e => set({ where: Object.fromEntries(where.map(([a, b], j) => j === i ? [e.target.value, b] : [a, b])) })}>
                                {data.fields.map(x => <option key={x}>{x}</option>)}
                            </select>
                            <span>=</span>
                            <select aria-label={`Condition ${i + 1} value`} value={v} onChange={e => set({ where: Object.fromEntries(where.map(([a, b], j) => j === i ? [a, e.target.value] : [a, b])) })}>
                                {[...new Set([v, ...tokens])].map(x => <option key={x}>{x}</option>)}
                            </select>
                            <button className="quiet" aria-label={`Remove condition ${i + 1}`} onClick={() => set({ where: where.length > 1 ? Object.fromEntries(where.filter((_, j) => j !== i)) : undefined }, 'Condition removed')}>✕</button>
                        </div>
                    ))}
                    {tokens.length > 0 && <button className="quiet" onClick={() => set({ where: { ...(spec.where ?? {}), [data.fields.find(x => !(x in (spec.where ?? {}))) ?? 'id']: tokens[0] } }, 'Condition added')}>+ Condition</button>}
                </div>
            </Section>

            <Section title={spec.type === 'List' ? 'Its columns' : 'Its fields'}>
                <table className="fields-table">
                    <thead><tr><th>Property</th><th>Data field</th><th title="People may edit it">Edit</th><th /></tr></thead>
                    <tbody>{select.map((s, i) => (
                        <tr key={i}>
                            <td><select aria-label={`Field ${i + 1} property`} value={s.property} onChange={e => setSelect(i, { property: e.target.value, field: spec.each ? '.' : guessField(e.target.value, fields) })}>
                                {(entity?.properties ?? []).map(p => <option key={p.name}>{p.name}</option>)}
                            </select></td>
                            <td><select aria-label={`Field ${i + 1} data`} value={s.field} onChange={e => setSelect(i, { field: e.target.value })}>
                                {[...new Set([s.field, ...fields])].map(f => <option key={f}>{f}</option>)}
                            </select></td>
                            <td><input type="checkbox" aria-label={`Field ${i + 1} editable`} checked={!!s.edit} disabled={!!spec.each} onChange={e => setSelect(i, { edit: e.target.checked || undefined })} /></td>
                            <td className="nowrap">
                                <button className="quiet" aria-label={`Field ${i + 1} up`} disabled={i === 0} onClick={() => moveSelect(i, -1)}>↑</button>
                                <button className="quiet" aria-label={`Field ${i + 1} down`} disabled={i === select.length - 1} onClick={() => moveSelect(i, 1)}>↓</button>
                                <button className="quiet" aria-label={`Remove field ${i + 1}`} onClick={() => set({ select: select.filter((_, j) => j !== i) }, `${s.property} taken out`)}>✕</button>
                            </td>
                        </tr>
                    ))}</tbody>
                </table>
                {entity && (() => {
                    const unused = entity.properties.filter(p => !select.some(s => s.property === p.name));
                    return unused.length > 0 && (
                        <select aria-label="Add a field" value="" onChange={e => set({ select: [...select, { field: spec.each ? '.' : guessField(e.target.value, fields), property: e.target.value }] }, `${e.target.value} added`)}>
                            <option value="">+ Field…</option>
                            {unused.map(p => <option key={p.name}>{p.name}</option>)}
                        </select>
                    );
                })()}
            </Section>

            {spec.type !== 'List' && spec.type !== 'Detail' && spec.type !== 'Measures' && Extensions.shared.drawsRows(spec.type) && (
                <Section title="Choosing">
                    <label>A click chooses <select aria-label="Chooses" value={spec.chooses ?? ''} onChange={e => set({ chooses: e.target.value || undefined })}>
                        <option value="">nothing</option>
                        {Object.keys(page.context ?? {}).map(c => <option key={c} value={c}>the {c}</option>)}
                    </select></label>
                </Section>
            )}

            {spec.type === 'List' && (
                <Section title="Choosing and searching">
                    <label>A click chooses <select aria-label="Chooses" value={spec.chooses ?? ''} onChange={e => set({ chooses: e.target.value || undefined })}>
                        <option value="">nothing</option>
                        {Object.keys(page.context ?? {}).map(c => <option key={c} value={c}>the {c}</option>)}
                    </select></label>
                    <label><input type="checkbox" aria-label="Search" checked={!!spec.search} onChange={e => set({ search: e.target.checked ? select.map(s => s.field).filter(f => f !== '.') : undefined })} /> A search box (on its columns)</label>
                </Section>
            )}

            <Section title="Changes, saved with">
                {[['update', 'Edits'], ['add', 'Adding'], ['remove', 'Removing']].map(([kind, label]) => (
                    <div key={kind} className="right">
                        <label>{label} <select aria-label={`${label} with`} value={spec[kind] ?? ''} onChange={e => set({ [kind]: e.target.value || undefined }, e.target.value ? `${label} with ${e.target.value}` : `No ${label.toLowerCase()}`)}>
                            <option value="">— not allowed —</option>
                            {ops.map(o => <option key={o}>{o}</option>)}
                        </select></label>
                        <Right kind={kind} />
                    </div>
                ))}
            </Section>

            <Section title="Buttons">
                {(entity?.operations ?? []).filter(o => o.kind === 'lifecycle' || /update-status/.test(o.id)).map(o => (
                    <label key={o.id}><input type="checkbox" checked={(spec.operations ?? []).includes(o.id)}
                        onChange={e => set({ operations: e.target.checked ? [...(spec.operations ?? []), o.id] : (spec.operations ?? []).filter(x => x !== o.id) })} /> {o.id}</label>
                ))}
            </Section>

            </>}

            <section className="problems" aria-label="Problems">
                <h4>{problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'}: the page shows it as it was until fixed` : 'No problems'}</h4>
                {problems.length > 0 && <ul>{problems.map(x => <li key={x}>{x.replace(`${name}: `, '')}</li>)}</ul>}
            </section>
        </aside>
    );
}

// A Filter panel's own choices: its criteria (a property of its entity and how it tests it), and the panels it narrows
// (none ticked: every List and Measures panel of its entity).
function FilterOptions({ spec, set, entity, panels, name }) {
    const filters = spec.filters ?? [];
    const setFilter = (i, patch) => set({ filters: filters.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
    const props = entity?.properties ?? [];
    const others = Object.entries(panels).filter(([n, x]) => n !== name && ['List', 'Measures'].includes(x.type));
    const applies = spec.applies ?? [];
    return (
        <>
            <Section title="Its filters">
                <table className="fields-table">
                    <thead><tr><th>Field</th><th>Test</th><th /></tr></thead>
                    <tbody>{filters.map((x, i) => (
                        <tr key={i}>
                            <td><select aria-label={`Filter ${i + 1} field`} value={x.field} onChange={e => { const p = props.find(q => (q.field ?? q.name) === e.target.value); setFilter(i, { field: e.target.value, property: p?.name, title: p?.title }); }}>
                                {props.map(p => <option key={p.field ?? p.name} value={p.field ?? p.name}>{p.title ?? p.name}</option>)}
                            </select></td>
                            <td><select aria-label={`Filter ${i + 1} test`} value={x.op ?? 'equals'} onChange={e => setFilter(i, { op: e.target.value })}>
                                {FILTER_OPS.map(o => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
                            </select></td>
                            <td><button className="quiet" aria-label={`Remove filter ${i + 1}`} onClick={() => set({ filters: filters.filter((_, j) => j !== i) }, 'Filter removed')}>✕</button></td>
                        </tr>
                    ))}</tbody>
                </table>
                {props.length > 0 && (
                    <select aria-label="Add a filter" value="" onChange={e => { const p = props.find(q => (q.field ?? q.name) === e.target.value); set({ filters: [...filters, { field: e.target.value, property: p?.name, title: p?.title, op: 'equals' }] }, `Filter by ${p?.title ?? e.target.value}`); }}>
                        <option value="">+ Filter…</option>
                        {props.map(p => <option key={p.field ?? p.name} value={p.field ?? p.name}>{p.title ?? p.name}</option>)}
                    </select>
                )}
            </Section>
            <Section title="It narrows">
                {others.length ? others.map(([n, x]) => (
                    <label key={n}><input type="checkbox" checked={applies.includes(n)}
                        onChange={e => set({ applies: e.target.checked ? [...applies, n] : applies.filter(a => a !== n).length ? applies.filter(a => a !== n) : undefined })} /> {x.title ?? n}</label>
                )) : <span className="hint">no list on the page</span>}
                {!applies.length && <span className="hint">none ticked: every list of {spec.entity}</span>}
            </Section>
        </>
    );
}

// A registered type's own options (extensions.js), as it declares them: a field is picked from the entity's properties
// (those of a kind it accepts) and added to the panel's fields when it isn't one of them yet.
function TypeOptions({ type, spec, set, entity, fields }) {
    return (
        <Section title={`As a ${type.title?.replace(/\s*\(.*$/, '') ?? type.type}`}>
            {type.options.map(o => {
                if (o.kind !== 'field') return null;
                const fits = entity.properties.filter(p => !o.accepts || o.accepts.includes(controlFor(p, entity).control));
                const pick = property => {
                    if (!property) return set({ [o.name]: undefined }, `${o.title ?? o.name}: none`);
                    const prop = entity.properties.find(p => p.name === property), field = prop.field ?? prop.name;
                    const select = spec.select ?? [];
                    const has = o.select === false || select.some(s => s.field === field);
                    set({ [o.name]: field, ...(has ? {} : { select: [...select, { field: fields.includes(field) ? field : guessField(property, fields), property, title: prop.title }] }) }, `${o.title ?? o.name}: ${prop.title ?? property}`);
                };
                const current = entity.properties.find(p => (p.field ?? p.name) === spec[o.name])?.name ?? '';
                return (
                    <label key={o.name} title={o.hint}>{o.title ?? o.name}{o.required ? ' *' : ''} <select aria-label={o.title ?? o.name} value={current} onChange={e => pick(e.target.value)}>
                        <option value="">{o.required ? 'Choose…' : '— none —'}</option>
                        {fits.map(p => <option key={p.name} value={p.name}>{p.title ?? p.name}</option>)}
                    </select></label>
                );
            })}
        </Section>
    );
}
