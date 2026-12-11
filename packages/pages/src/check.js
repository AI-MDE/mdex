// What is wrong with a page, before anyone opens it: its layout (tree.js: docs/layout.md §2), its panels against
// the model (entities, properties, operations), its bindings against the context, and, given a sample of the page data,
// against that data. An AI's page is checked the same way as a person's.
import { check as checkLayout, panelsOf } from './tree.js';
import { FILTER_OPS, FilterCriteria, CONTEXT_VALUES, pageSizeOf } from './orchestrator.js';
import { Extensions, accepts } from './extensions.js';
import { controlFor } from './controls.js';

/** The panel types a page may use: the built-ins and every registered one (extensions.js). */
export const panelTypes = () => Extensions.shared.panelTypes();

/** A registered type's option (extensions.js): set when required; a field one of the panel's, of a kind it accepts. */
export function checkOption(p, o, e) {
    const v = p[o.name], title = o.title ?? o.name;
    if (v == null || v === '') return o.required ? [`its ${title} is not set`] : [];
    if (o.kind !== 'field') return [];
    const prop = e.properties.find(q => (q.field ?? q.name) === v);
    if (!prop) return [`its ${title}: ${p.entity} has no ${v}`];
    if (o.select !== false && !(p.select ?? []).some(s => s.field === v)) return [`its ${title} ${v} is not among its fields`];
    if (o.accepts && !o.accepts.includes(controlFor(prop, e).control)) return [`its ${title} ${v} is not ${o.accepts.join(' or ')}`];
    return [];
}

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
    // a record chosen ({ entity, from }), or a plain value ({ value: kind or [values] })
    for (const [name, c] of Object.entries(page.context ?? {})) {
        if (c && !c.from && 'value' in c) {
            if (Array.isArray(c.value) ? !c.value.length : !CONTEXT_VALUES.includes(c.value))
                out.push(`context ${name}: a value is one of ${CONTEXT_VALUES.join(', ')}, or a list of its values`);
        } else if (!model.entities[c.entity]) out.push(`context ${name}: no entity ${c.entity}`);
    }
    // lookups: where a linked entity's records are, to choose one
    for (const [entity, l] of Object.entries(page.lookups ?? {})) {
        if (!model.entities[entity]) out.push(`lookups: no entity ${entity}`);
        if (data && !Array.isArray(data[l.from])) out.push(`lookups: the page data has no ${l.from} (for ${entity})`);
        else if (data && data[l.from].length && !(l.value in data[l.from][0])) out.push(`lookups: the page data's ${l.from} has no ${l.value}`);
    }
    // panels
    for (const [n, p] of Object.entries(panels)) {
        const e = model.entities[p.entity];
        const type = Extensions.shared.panel(p.type);
        if (!type) out.push(`${n}: no panel type ${p.type}`);
        if (!e) { out.push(`${n}: no entity ${p.entity}`); continue; }
        // a registered type's own options (its check), beyond what every panel is checked for below
        for (const o of type?.options ?? []) out.push(...checkOption(p, o, e).map(x => `${n}: ${x}`));
        if (type?.check) out.push(...type.check(p, e, model).map(x => `${n}: ${x}`));
        for (const s of p.select ?? [])
            if (!e.properties.some(q => q.name === s.property)) out.push(`${n}: ${p.entity} has no property ${s.property}`);
        // a dashboard's measures (measures.js): a known aggregate, of an attribute the entity has
        for (const m of p.type === 'Measures' ? p.measures ?? [] : []) {
            if (!['count', 'sum', 'avg', 'min', 'max'].includes(m.aggregate)) out.push(`${n}: ${m.title}: no aggregate ${m.aggregate}`);
            for (const f of [m.aggregate !== 'count' ? m.attribute : null, m.by, ...Object.keys(m.where ?? {})].filter(Boolean))
                if (!e.properties.some(q => (q.field ?? q.name) === f)) out.push(`${n}: ${m.title}: ${p.entity} has no ${f}`);
        }
        // a Filter panel (pages-by-convention.md#search-and-filters): its criteria, the panels it narrows; it reads no data
        if (p.type === 'Filter') {
            const filters = p.filters ?? [];
            if (!filters.length && !p.search && !p.more) out.push(`${n}: a Filter panel with no filters, search or More`);
            const names = filters.map(x => x.name ?? x.field);
            for (const x of filters) {
                const nm = x.name ?? x.field;
                if (!x.field) out.push(`${n}: a filter with no field`);
                else if (!e.properties.some(q => (q.field ?? q.name) === x.field || q.name === x.property)) out.push(`${n}: ${p.entity} has no ${x.field}`);
                if (x.op && !FILTER_OPS.includes(x.op)) out.push(`${n}: ${nm}: no filter op ${x.op} (one of ${FILTER_OPS.join(', ')})`);
                if (names.indexOf(nm) !== names.lastIndexOf(nm) && names.indexOf(nm) === filters.indexOf(x)) out.push(`${n}: two filters named ${nm}`);
                if (page.context?.[nm]) out.push(`${n}: ${nm} is the page's context (a choice), not a filter's name`);
            }
            for (const a of p.applies ?? []) if (!panels[a]) out.push(`${n}: applies to ${a}, not a panel of the page`);
            // its quick search: fields the entity has
            for (const f of p.search ?? []) if (!e.properties.some(q => (q.field ?? q.name) === f)) out.push(`${n}: searches ${f}, which ${p.entity} has not`);
            if (p.search && !p.search.length) out.push(`${n}: a quick search over no fields`);
            const extra = [p.search ? FilterCriteria.searchName(p) : null, p.more ? FilterCriteria.moreName(p) : null].filter(Boolean);
            for (const x of extra) if (names.includes(x) || page.context?.[x]) out.push(`${n}: ${x} is the name of its ${x === FilterCriteria.searchName(p) ? 'quick search' : 'More filters'} and of another filter or choice`);
            continue;
        }
        if (type?.rows === false || type?.ownData) continue;   // a registered type that draws no records, or reads its own: its own check said what it needs
        // a field drawn with another control: one registered that accepts it
        for (const s of p.select ?? []) {
            if (!s.control) continue;
            const c = Extensions.shared.control(s.control), prop = e.properties.find(q => q.name === s.property);
            if (!c) out.push(`${n}: ${s.field} is drawn by ${s.control}, not a registered control`);
            else if (prop && !accepts(c, prop, controlFor(prop, e).control)) out.push(`${n}: the control ${s.control} does not draw ${s.field}`);
        }
        // List hooks: operations above it and on each row, of the model
        for (const op of [...(p.toolbar ?? []), ...(p.rowActions ?? [])])
            if (!Object.values(model.entities).some(x => x.operations.some(o => o.id === op))) out.push(`${n}: no operation ${op}`);
        if (p.rowActions && p.each) out.push(`${n}: a list of items has no row actions`);
        for (const op of p.operations ?? [])
            if (!Object.values(model.entities).some(x => x.operations.some(o => o.id === op))) out.push(`${n}: no operation ${op}`);
        for (const kind of ['update', 'add', 'remove'])
            if (p[kind] && !Object.values(model.entities).some(x => x.operations.some(o => o.id === p[kind]))) out.push(`${n}: ${kind} with ${p[kind]}, not an operation in the model`);
        const updates = p.update ?? (p.operations ?? []).find(o => /\.update$/.test(o));
        for (const s of p.select ?? []) if (s.edit && !updates) out.push(`${n}: ${s.field} is to be edited, but the panel names no operation to update with`);
        if (p.each && (p.select ?? []).some(s => s.edit)) out.push(`${n}: the items of ${p.each} are added and removed, not edited`);
        // kept in a sequence: an attribute of its entity orders it (and is written when a person moves a record)
        if (p.sequence && !['List', 'Tree'].includes(p.type)) out.push(`${n}: a ${p.type} keeps no sequence; a List or a Tree does`);
        else if (p.sequence && !model.entities[p.entity]?.properties?.some(x => (x.field ?? x.name) === p.sequence)) out.push(`${n}: sequence ${p.sequence}, not an attribute of ${p.entity}`);
        if (p.chooses && !page.context?.[p.chooses]) out.push(`${n}: chooses ${p.chooses}, not in the page's context`);
        else if (p.chooses && !page.context[p.chooses].from) out.push(`${n}: chooses ${p.chooses}, a value, not a record (set it with set())`);
        // read a page at a time: a whole number of records, for a panel of many records
        if (p.read !== undefined) {
            if (!pageSizeOf(p)) out.push(`${n}: read.pageSize is a number of records, more than 0`);
            else if (p.type === 'Detail' || p.each) out.push(`${n}: a ${p.each ? 'list of items' : 'Detail'} is not read a page at a time`);
        }
        for (const v of Object.values(p.where ?? {}))
            for (const [, name] of String(v).matchAll(/\{([\w-]+)(?:\.[\w-]+)?\}/g))
                if (!page.context?.[name]) out.push(`${n}: ${v} names ${name}, not in the page's context`);
        if (data) {
            const rows = data[p.from];
            if (!Array.isArray(rows)) { if (!pageSizeOf(p)) out.push(`${n}: the page data has no ${p.from}`); continue; }   // a paged list is read apart
            const row = p.each ? rows.find(r => Array.isArray(r[p.each]) && r[p.each].length)?.[p.each]?.[0] : rows[0];
            // A field the entity's model defines is the model's to judge (above): a record leaves out a field it has no
            // value for (an optional one never set), so its absence from the data says nothing. Only a field the model
            // does not define (a page over data alone) is looked for in the data, in any of its records.
            const defined = f => !!e?.properties.some(q => (q.field ?? q.name) === f);
            const items = p.each ? rows.flatMap(r => (Array.isArray(r?.[p.each]) ? r[p.each] : [])) : rows;
            if (row !== undefined) for (const s of p.select ?? [])
                if (s.field !== '.' && !defined(s.field) && !items.some(r => r && typeof r === 'object' && s.field in r)) out.push(`${n}: the page data's ${p.from} has no ${s.field}`);
        }
    }
    return out;
}
