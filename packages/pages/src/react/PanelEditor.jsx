// A panel's own design (docs/panels.md): what it shows (List or Detail), of which entity, from which of the page data's
// lists and which of its records (where, each), its fields and which may be edited, what it chooses, and the operations
// that save its changes. Every choice is offered from the model and the page data, so a panel is made by choosing, not
// typing; the page's check runs on every change and the panel is drawn live beside it while it has no problems.
import { PANEL_TYPES } from '../check.js';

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
                <label>Shows <select aria-label="Shows" value={spec.type} onChange={e => set({ type: e.target.value, ...(e.target.value === 'Detail' ? { chooses: undefined, search: undefined } : {}) }, `Shows: ${e.target.value}`)}>
                    {PANEL_TYPES.map(t => <option key={t} value={t}>{t === 'List' ? 'List (many records)' : 'Detail (one record)'}</option>)}
                </select></label>
                <label>Entity <select aria-label="Entity" value={spec.entity} onChange={e => set({ entity: e.target.value, select: [], update: undefined, add: undefined, remove: undefined, operations: undefined }, `Entity: ${e.target.value}`)}>
                    {Object.keys(model.entities).map(k => <option key={k} value={k}>{model.entities[k].name ?? k}</option>)}
                </select></label>
            </Section>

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

            <section className="problems" aria-label="Problems">
                <h4>{problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'}: the page shows it as it was until fixed` : 'No problems'}</h4>
                {problems.length > 0 && <ul>{problems.map(x => <li key={x}>{x.replace(`${name}: `, '')}</li>)}</ul>}
            </section>
        </aside>
    );
}
