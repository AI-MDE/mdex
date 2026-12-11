// Pages by convention (mde specs/design/framework/pages-by-convention.md): a profile page for each root entity of a
// model, drawn by the framework with no page written by anyone. A root is an entity that is not a composition child.
// Its profile: the list of its records (left, under a Filter panel when it has something to filter by: its enum, status
// and reference columns, up to three), the chosen record's details (right), and below them the records that
// refer to it, one panel each, as tabs when there are several. A composition child is edited in place, added with its
// parent filled in, and removed; an association's records are listed. What a person may do follows the operations'
// roles (the orchestrator), so the same page serves every role.
//
//   new ProfilePages(model).pages()  -> { <page id>: page JSON }, checked by check.js like any page
//   new ProfilePages(model).roots()  -> the entities that have a profile
//
// A page an application writes, or saves from the designer, replaces its profile: these are the defaults.
import { RuntimeModel } from './RuntimeModel.js';

const LIST_COLUMNS = 5;
const FILTERS = 3;
// What a list is filtered by, by convention: a choice of values (an enum, the status) or of records (a reference).
const filterable = p => p.kind === 'relationship' || !!p.values?.length || p.role === 'status';
const kebab = s => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
const camel = s => s.charAt(0).toLowerCase() + s.slice(1);

export class ProfilePages {
    // `overrides`: the UI definition's `profiles` (each profile page's file, specs/design/pages/<page>.json), by entity: { omit, columns, filters, hidden, children, tabs } (specs/design/ui.json,
    // mde specs/design/framework/pages-by-convention.md). What they leave out follows the conventions.
    constructor(model, overrides = {}) {
        this.model = model;
        this.overrides = overrides;
    }

    /** The entities with a profile: those no composition makes another's child. */
    roots() {
        const children = new Set();
        for (const [name, e] of Object.entries(this.model.entities))
            for (const p of e.properties) if (p.kind === 'relationship' && p.relationshipKind === 'composition') children.add(name);
        return Object.keys(this.model.entities).filter(n => !children.has(n) && !this.overrides[n]?.omit);
    }

    /** Every root's profile page, by its id (the entity's name, in kebab case). */
    pages() {
        return Object.fromEntries(this.roots().map(name => [kebab(name), this.page(name)]));
    }

    /** One root's profile page. */
    page(name) {
        const e = this.model.entities[name], ctx = camel(name), id = kebab(name);
        const has = (entity, op) => this.model.entities[entity]?.operations.some(o => o.operation === op);
        const opId = (entity, op) => RuntimeModel.operationId(entity, op);
        const panels = {}, lookups = {};
        const lookupFor = props => { for (const p of props) if (p.kind === 'relationship' && this.model.entities[p.entity]) {
            const target = this.model.entities[p.entity];
            lookups[p.entity] = { from: p.entity, value: target.key, label: target.label };
        } };
        // The operations a person runs from a record: its transitions and custom ones (not its reads and CRUD).
        const actions = entity => (this.model.entities[entity]?.operations ?? [])
            .filter(o => !['get', 'list', 'create', 'update', 'delete'].includes(o.operation)).map(o => o.id);

        // The list: its label first, then the properties a person reads, up to LIST_COLUMNS.
        const o = this.overrides[name] ?? {};
        const hidden = new Set(o.hidden ?? []);
        // The list's columns: the override's, in its order; else the label first, then what a person reads, up to LIST_COLUMNS.
        const listed = o.columns
            ? o.columns.map(f => e.properties.find(p => p.field === f)).filter(Boolean)
            : [...e.properties.filter(p => p.field === e.label), ...e.properties.filter(p => p.field !== e.label && !p.readOnly && !hidden.has(p.field))].slice(0, LIST_COLUMNS);
        // Nested records (projects with sub-projects): a tree, unless its page's file says a flat list (view: 'list').
        const tree = e.parent && o.view !== 'list';
        if (tree && !listed.some(p => p.field === e.parent)) listed.push(e.properties.find(p => p.field === e.parent));
        lookupFor(listed);
        panels[`${id}-list`] = {
            type: tree ? 'Tree' : 'List', entity: name, from: name, title: e.plural ?? e.name,
            ...(tree ? { parent: e.parent } : {}),
            // kept in a sequence (its page's file says which attribute): in that order, moved up and down (and, in a
            // tree, under another parent) by whoever may update its records, Save writing the new order
            ...(o.sequence ? { sequence: o.sequence } : {}),
            ...((o.sequence || tree) && has(name, 'update') ? { update: opId(name, 'update') } : {}),
            select: listed.map(p => ({ field: p.field, property: p.name, title: p.title })),
            search: listed.filter(p => p.kind === 'attribute').map(p => p.field),
            chooses: ctx,
            operations: [opId(name, 'list')],
            ...(has(name, 'create') ? { add: opId(name, 'create') } : {}),
        };

        // Its filters (pages-by-convention.md#search-and-filters): the override's fields, in order ([]: none); else its
        // list's columns that are a choice, up to FILTERS. Each in the address by its field (another name if it is the
        // page's choice).
        const filterBy = o.filters
            ? o.filters.map(f => e.properties.find(p => p.field === f)).filter(Boolean)
            : listed.filter(filterable).slice(0, FILTERS);
        lookupFor(filterBy);
        if (filterBy.length) panels[`${id}-filter`] = {
            type: 'Filter', entity: name, title: 'Filter',
            filters: filterBy.map(p => ({ ...(p.field === ctx ? { name: `${p.field}Filter` } : {}), field: p.field, property: p.name, title: p.title, op: 'equals' })),
            applies: [`${id}-list`],
        };

        // The details: every property but the key; what the runtime sets is shown, never edited.
        const shown = e.properties.filter(p => p.field !== e.key && !hidden.has(p.field));
        lookupFor(shown);
        const updates = has(name, 'update');
        panels[`${id}-detail`] = {
            type: 'Detail', entity: name, from: name, title: e.name,
            where: { [e.key]: `{${ctx}}` },
            select: shown.map(p => ({ field: p.field, property: p.name, title: p.title, ...(updates && !p.readOnly ? { edit: true } : {}) })),
            operations: [opId(name, 'get'), ...(updates ? [opId(name, 'update')] : []), ...actions(name)],
            ...(updates ? { update: opId(name, 'update') } : {}),
        };

        // The records that refer to it: a composition's edited in place, an association's listed.
        const childCells = [];
        // The children: the override's, in its order (a relationship's name); else every one, as the model has them.
        const rels = o.children ? o.children.map(n => e.relationships.find(r => r.name === n)).filter(Boolean) : e.relationships;
        for (const rel of rels) {
            const child = this.model.entities[rel.entity];
            if (!child) continue;
            const owned = rel.kind === 'composition';
            const props = child.properties.filter(p => p.field !== rel.foreignKey && p.field !== child.key && !(p.readOnly && p.field !== child.label));
            lookupFor(props);
            const panel = `${id}-${kebab(rel.name)}`;
            panels[panel] = {
                type: 'List', entity: rel.entity, from: rel.entity, title: child.plural ?? child.name,
                where: { [rel.foreignKey]: `{${ctx}}` },
                select: props.map(p => ({ field: p.field, property: p.name, title: p.title, ...(owned && has(rel.entity, 'update') && !p.readOnly ? { edit: true } : {}) })),
                operations: [opId(rel.entity, 'list'), ...actions(rel.entity)],
                // the child's own sequence (its page's file), as on its own page
                ...(this.overrides[rel.entity]?.sequence ? { sequence: this.overrides[rel.entity].sequence } : {}),
                ...((owned || this.overrides[rel.entity]?.sequence) && has(rel.entity, 'update') ? { update: opId(rel.entity, 'update') } : {}),
                ...(has(rel.entity, 'create') ? { add: opId(rel.entity, 'create') } : {}),
                ...(owned && has(rel.entity, 'delete') ? { remove: opId(rel.entity, 'delete') } : {}),
            };
            childCells.push({ id: panel, panel });
        }

        // the list, under its Filter panel when it has one (a row of fields: no title bar, its own height)
        const list = { id: `${id}-list`, panel: `${id}-list` };
        const left = panels[`${id}-filter`]
            ? { id: `${id}-browse`, group: { orientation: 'vertical', sizes: ['auto', 'auto'], cells: [{ id: `${id}-filter`, panel: `${id}-filter`, resize: false, controls: { bar: false } }, list] } }
            : list;
        const detail = { id: `${id}-detail`, panel: `${id}-detail` };
        const below = childCells.length === 1 ? childCells[0]
            : childCells.length > 1 ? { id: `${id}-children`, group: o.tabs === false
                ? { orientation: 'vertical', sizes: childCells.map(() => 'auto'), cells: childCells }
                : { orientation: 'vertical', presentation: 'tabs', cells: childCells } } : null;
        const right = below
            ? { id: `${id}-record`, group: { orientation: 'vertical', sizes: ['auto', 'auto'], cells: [detail, below] } }
            : detail;
        return {
            title: e.plural ?? e.name,
            ...(o.icon ? { icon: o.icon } : {}),   // its page's file's, written by its designer; none: the menu shows the initial
            pattern: 'profile',
            context: { [ctx]: { entity: name, from: name, key: e.key } },
            lookups,
            panels,
            layout: { id: 'root', group: { orientation: 'horizontal', sizes: [40, 60], cells: [left, right] } },
        };
    }
}
