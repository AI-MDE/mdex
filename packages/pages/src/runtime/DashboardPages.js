// A dashboard for each of the design's dashboard pages (a page of kind `dashboard` with its `measures`, Method
// capability-design.md), drawn by the framework with no page written: a Measures panel per entity its measures are
// about, one above the other. Who sees it: the page's `roles`.
//
//   new DashboardPages(model, uiPages).pages()  -> { <page id>: page JSON }, checked by check.js like any page
//
// `uiPages` is the UI definition's `pages` (GET /meta/ui): its dashboards are drawn, the rest is not these.

export class DashboardPages {
    constructor(model, designPages = {}) {
        this.model = model;
        this.designPages = designPages;
    }

    /** Each dashboard, by its design id, with the roles it is for (`roles`, beside the page JSON's own fields). */
    pages() {
        const out = {};
        for (const [id, d] of Object.entries(this.designPages)) {
            if (d?.kind !== 'dashboard' || !d.measures?.length) continue;
            const page = this.page(id, d);
            if (page) out[id] = page;
        }
        return out;
    }

    page(id, d) {
        const byEntity = new Map();
        for (const m of d.measures) if (this.model.entities[m.entity]) byEntity.set(m.entity, [...(byEntity.get(m.entity) ?? []), m]);
        if (!byEntity.size) return null;
        const panels = {}, lookups = {};
        for (const [entity, measures] of byEntity) {
            panels[`${id}-${entity}`] = { type: 'Measures', entity, from: entity, title: this.model.entities[entity].plural ?? this.model.entities[entity].name, measures };
            // A group by a reference is named by its record's label: the page reads that entity's records too.
            for (const m of measures) {
                const prop = m.by && this.model.entities[entity].properties.find(p => p.field === m.by);
                const target = prop?.kind === 'relationship' && this.model.entities[prop.entity];
                if (target) lookups[prop.entity] = { from: prop.entity, value: target.key, label: target.label };
            }
        }
        const cells = Object.keys(panels).map(p => ({ id: p, panel: p }));
        return {
            title: d.title, ...(d.icon ? { icon: d.icon } : {}), pattern: 'dashboard', roles: d.roles ?? [], context: {}, lookups, panels,
            layout: cells.length === 1 ? { id: 'root', panel: cells[0].panel }
                : { id: 'root', group: { orientation: 'vertical', sizes: cells.map(() => 'auto'), cells } },
        };
    }
}
