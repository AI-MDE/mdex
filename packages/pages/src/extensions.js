// What an application adds to the framework (mde specs/design/framework/pages-extensions.md, core 1): panel types,
// controls, operation forms, page templates and pages of its own; add-ons to follow. The built-ins are registered here
// the same way as anyone's, so nothing in the framework keeps a fixed list: the page (Page.jsx), the page check
// (check.js), the designer's panel editor, the fields (Field.jsx, Input) and the runtime app (RuntimeApp.jsx) all ask
// the registry. No React here: the check runs in Node too; the React side gives the built-ins' components (implement).
//
//   Extensions.shared.add({ panels: [...], controls: [...], forms: [...], templates: [...], pages: [...] })
//
// A control: { name, title, accepts?, default?, View, Editor? }
//   accepts    which fields it may draw: { kinds?: ['attribute' | 'relationship'], roles?, types?, controls? } (each
//              given must match the property: its kind, its role, its type, the control the model gives it). None: any.
//   default    true: it draws every field it accepts unless the page names another (else only where a page names it,
//              select: [{ field, property, control: 'avatar' }])
//   View       ({ f, value, record }): the value shown; Editor ({ f, value, onChange, record }): edited (none: read only)
// A template: { name, pages(model, ui) → { id: page } }: pages made from the model (the built-ins: dashboards, profiles)
// A page of its own: { id, title, roles?, Component({ model, roles, source, navigation }) }: drawn in the same shell and
//   menu, with no designer
// A panel type may say ownData: true: it reads its own data; the page reads nothing for it and its changes are not the
//   page's Save (the page says nothing is pending for it).
//
// A panel type: { type, title, Component, rows?, options?, check? }
//   Component  ({ page, name, spec, model }): drawn inside the block the framework gives (title bar, fold, maximize,
//              height, the person's layout, the page's one Save). It gets its data from page.view(name), as List does.
//   rows       true (the default): it draws records, so a Filter panel of its entity narrows it, and the page check
//              checks its entity, select, operations and where as for a List. false: none of that (Filter).
//   options    what the panel's spec says beyond every panel's (entity, from, select, operations), each
//              { name, title, kind: 'field', accepts?, required?, hint? }: the designer's panel editor offers them,
//              and the page check checks them. A 'field' is one of the entity's properties, among the panel's fields;
//              `accepts` narrows which, by the control the model gives it: ['date'], ['badge', 'link'] (a choice).
//              `select: false`: it needn't be among the panel's fields (a chart reads the records themselves).
//   check      (spec, entity, model) -> [problems]: anything more its options can't say.

// the built-in types (declared before the class: its shared instance is made as the class is defined)
const BUILT_IN = [
    { type: 'List', title: 'List (many records)', rows: true },
    { type: 'Detail', title: 'Detail (one record)', rows: true, single: true },
    // records nested under a parent of their own kind (projects with sub-projects): a tree that folds
    { type: 'Tree', title: 'Tree (nested records)', rows: true, options: [
        { name: 'parent', title: 'Parent', kind: 'field', accepts: ['link'], required: true, hint: 'The reference to a record of the same kind' },
    ] },
    { type: 'Measures', title: 'Measures (counts and totals)', rows: true },
    { type: 'Filter', title: 'Filter (criteria for other panels)', rows: false },
    // a chart of the records by a field: how many, or the total of a number; bar or pie, the person switching
    { type: 'Chart', title: 'Chart (by a field, bar or pie)', rows: true, options: [
        { name: 'by', title: 'By', kind: 'field', accepts: ['badge', 'link', 'text', 'title'], required: true, select: false, hint: 'One bar or slice for each of its values' },
        { name: 'value', title: 'Total of', kind: 'field', accepts: ['number'], select: false, hint: 'None: how many records' },
    ] },
];

// the built-in controls: the model's roles pick them (controls.js); their View and Editor come from Field.jsx and panels.jsx
const BUILT_IN_CONTROLS = ['text', 'title', 'badge', 'date', 'number', 'contact', 'checkbox', 'link'].map(name => ({ name, title: name[0].toUpperCase() + name.slice(1) }));

/** Whether a control accepts a property: each of its accepts that is given matches. */
export function accepts(control, property, given) {
    const a = control?.accepts;
    if (!a) return true;
    const kind = property?.kind ?? 'attribute';
    return (!a.kinds || a.kinds.includes(kind)) && (!a.roles || a.roles.includes(property?.role)) &&
        (!a.types || a.types.includes(property?.type)) && (!a.controls || a.controls.includes(given));
}

export class Extensions {
    static shared = new Extensions();

    #panels = new Map();
    #forms = new Map();
    #controls = new Map();
    #templates = new Map();
    #pages = new Map();

    constructor() {
        for (const p of BUILT_IN) this.#panels.set(p.type, { ...p, builtIn: true });
        for (const c of BUILT_IN_CONTROLS) this.#controls.set(c.name, { ...c, builtIn: true });
    }

    /** An extension: what it registers. A name already registered is refused, unless it says `replaces: true`. */
    add({ panels = [], forms = [], controls = [], templates = [], pages = [] } = {}) {
        const put = (map, key, what, x) => {
            if (map.has(key) && !x.replaces) throw new Error(`${what} ${key} is registered already`);
            map.set(key, x);
        };
        for (const c of controls) {
            if (!c?.name || !c.View) throw new Error('a control with no name or no View');
            put(this.#controls, c.name, 'the control', c);
        }
        for (const t of templates) {
            if (!t?.name || typeof t.pages !== 'function') throw new Error('a template with no name or no pages(model, ui)');
            put(this.#templates, t.name, 'the template', t);
        }
        for (const p of pages) {
            if (!p?.id || !p.Component) throw new Error('a page with no id or no Component');
            put(this.#pages, p.id, 'the page', p);
        }
        // an operation's own form, in place of the one its inputs give: { operation, Component({ page, form, record, submit, cancel }) }
        for (const f of forms) {
            if (!f?.operation || !f.Component) throw new Error('a form with no operation or no Component');
            if (this.#forms.has(f.operation) && !f.replaces) throw new Error(`a form for ${f.operation} is registered already`);
            this.#forms.set(f.operation, f);
        }
        for (const p of panels) {
            if (!p?.type) throw new Error('a panel type with no type');
            const was = this.#panels.get(p.type);
            if (was && !p.replaces) throw new Error(`the panel type ${p.type} is registered already`);
            this.#panels.set(p.type, { rows: true, ...p });
        }
        return this;
    }

    /** A built-in control's View and Editor, given by the React side (Field.jsx, panels.jsx). */
    implementControl(name, parts) {
        const was = this.#controls.get(name) ?? fail(`no control ${name}`);
        this.#controls.set(name, { ...was, ...parts });
    }
    /** One control's registration, or undefined; every control's name, the built-ins first. */
    control(name) { return this.#controls.get(name); }
    controls() { return [...this.#controls.keys()]; }
    /** The control an application registered as the default for a property the model gives `given`, if any. */
    defaultControl(property, given) {
        return [...this.#controls.values()].find(c => !c.builtIn && c.default && accepts(c, property, given))?.name ?? null;
    }

    /** The page templates, in the order registered (the built-ins first, once the runtime side has registered them). */
    templates() { return [...this.#templates.values()]; }
    /** The pages of the application's own, each a component. */
    pages() { return [...this.#pages.values()]; }

    /** A built-in type's component, given by the React side (panels.jsx). */
    implement(type, Component) {
        const was = this.#panels.get(type) ?? fail(`no panel type ${type}`);
        this.#panels.set(type, { ...was, Component });
    }

    /** The application's own form for an operation, if it registered one. */
    form(operation) { return this.#forms.get(operation) ?? null; }

    /** Every panel type's name, the built-ins first. */
    panelTypes() { return [...this.#panels.keys()]; }

    /** One panel type's registration, or undefined. */
    panel(type) { return this.#panels.get(type); }

    /** Whether a panel of this type draws records (a Filter of its entity narrows it). */
    drawsRows(type) { return this.#panels.get(type)?.rows !== false; }

    /** Whether a panel of this type reads its own data (the page reads nothing for it). */
    ownData(type) { return !!this.#panels.get(type)?.ownData; }
}

function fail(message) { throw new Error(message); }
