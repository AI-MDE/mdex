// What is wrong with a page, before anyone opens it: its layout (tree.js: docs/layout.md §2), its panels against
// the model (entities, properties, operations), its bindings against the context, and, given a sample of the page data,
// against that data. An AI's page is checked the same way as a person's.
import { check as checkLayout, panelsOf } from './tree.js';

export const PANEL_TYPES = ['List', 'Detail', 'Measures'];

/** Every problem with the page, as sentences; none: []. */
export function checkPage(page, model, data) {
    const out = [];
    const panels = page.panels ?? {};
    // layout
    out.push(...checkLayout(page.layout, Object.keys(panels)).filter(p => !/^.*: no panel /.test(p)));
    const placed = page.layout ? panelsOf(page.layout) : [];
    for (const n of placed) if (!panels[n]) out.push(`layout: no panel ${n}`);
    // a panel the layout leaves out is not drawn: it is there to be added again (the designer's + Add panel)
    // context
    for (const [name, c] of Object.entries(page.context ?? {}))
        if (!model.entities[c.entity]) out.push(`context ${name}: no entity ${c.entity}`);
    // lookups: where a linked entity's records are, to choose one
    for (const [entity, l] of Object.entries(page.lookups ?? {})) {
        if (!model.entities[entity]) out.push(`lookups: no entity ${entity}`);
        if (data && !Array.isArray(data[l.from])) out.push(`lookups: the page data has no ${l.from} (for ${entity})`);
        else if (data && data[l.from].length && !(l.value in data[l.from][0])) out.push(`lookups: the page data's ${l.from} has no ${l.value}`);
    }
    // panels
    for (const [n, p] of Object.entries(panels)) {
        const e = model.entities[p.entity];
        if (!PANEL_TYPES.includes(p.type)) out.push(`${n}: no panel type ${p.type}`);
        if (!e) { out.push(`${n}: no entity ${p.entity}`); continue; }
        for (const s of p.select ?? [])
            if (!e.properties.some(q => q.name === s.property)) out.push(`${n}: ${p.entity} has no property ${s.property}`);
        // a dashboard's measures (measures.js): a known aggregate, of an attribute the entity has
        for (const m of p.type === 'Measures' ? p.measures ?? [] : []) {
            if (!['count', 'sum', 'avg', 'min', 'max'].includes(m.aggregate)) out.push(`${n}: ${m.title}: no aggregate ${m.aggregate}`);
            for (const f of [m.aggregate !== 'count' ? m.attribute : null, m.by, ...Object.keys(m.where ?? {})].filter(Boolean))
                if (!e.properties.some(q => (q.field ?? q.name) === f)) out.push(`${n}: ${m.title}: ${p.entity} has no ${f}`);
        }
        for (const op of p.operations ?? [])
            if (!Object.values(model.entities).some(x => x.operations.some(o => o.id === op))) out.push(`${n}: no operation ${op}`);
        for (const kind of ['update', 'add', 'remove'])
            if (p[kind] && !Object.values(model.entities).some(x => x.operations.some(o => o.id === p[kind]))) out.push(`${n}: ${kind} with ${p[kind]}, not an operation in the model`);
        const updates = p.update ?? (p.operations ?? []).find(o => /\.update$/.test(o));
        for (const s of p.select ?? []) if (s.edit && !updates) out.push(`${n}: ${s.field} is to be edited, but the panel names no operation to update with`);
        if (p.each && (p.select ?? []).some(s => s.edit)) out.push(`${n}: the items of ${p.each} are added and removed, not edited`);
        if (p.chooses && !page.context?.[p.chooses]) out.push(`${n}: chooses ${p.chooses}, not in the page's context`);
        for (const v of Object.values(p.where ?? {}))
            for (const [, name] of String(v).matchAll(/\{([\w-]+)(?:\.[\w-]+)?\}/g))
                if (!page.context?.[name]) out.push(`${n}: ${v} names ${name}, not in the page's context`);
        if (data) {
            const rows = data[p.from];
            if (!Array.isArray(rows)) { out.push(`${n}: the page data has no ${p.from}`); continue; }
            const row = p.each ? rows.find(r => Array.isArray(r[p.each]) && r[p.each].length)?.[p.each]?.[0] : rows[0];
            if (row !== undefined) for (const s of p.select ?? [])
                if (s.field !== '.' && !(row && typeof row === 'object' && s.field in row)) out.push(`${n}: the page data's ${p.from} has no ${s.field}`);
        }
    }
    return out;
}
