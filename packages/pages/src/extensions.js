// What an application adds to the framework (mde specs/design/framework/pages-extensions.md, core 1): panel types for
// now; controls, page templates and add-ons to follow. The built-in types are registered here the same way as
// anyone's, so nothing in the framework keeps a fixed list: the page (Page.jsx), the page check (check.js) and the
// designer's panel editor all ask the registry. No React here: the check runs in Node too.
//
//   Extensions.shared.add({ panels: [{ type: 'Board', title: 'Board (records in lanes)', Component, check }] })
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
    { type: 'Measures', title: 'Measures (counts and totals)', rows: true },
    { type: 'Filter', title: 'Filter (criteria for other panels)', rows: false },
    // a chart of the records by a field: how many, or the total of a number; bar or pie, the person switching
    { type: 'Chart', title: 'Chart (by a field, bar or pie)', rows: true, options: [
        { name: 'by', title: 'By', kind: 'field', accepts: ['badge', 'link', 'text', 'title'], required: true, select: false, hint: 'One bar or slice for each of its values' },
        { name: 'value', title: 'Total of', kind: 'field', accepts: ['number'], select: false, hint: 'None: how many records' },
    ] },
];

export class Extensions {
    static shared = new Extensions();

    #panels = new Map();
    #forms = new Map();

    constructor() {
        for (const p of BUILT_IN) this.#panels.set(p.type, { ...p, builtIn: true });
    }

    /** An extension: its panel types. A type already registered is refused, unless it says `replaces: true`. */
    add({ panels = [], forms = [] } = {}) {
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
}

function fail(message) { throw new Error(message); }
