// One per page: it holds the context (what is chosen, kept in the address), reads the page data once, gives each panel
// its part through its DataView (from, where, each, select), and runs operations, then reads again. Panels hold no data
// and fetch nothing; they draw what view() gives and call choose(), edit(), add(), remove() and run(). No DOM, no React.
//
// Changes (docs/panels.md): what people change in any panel is the page's, not the panel's: edits, records added,
// records removed, kept apart from the data read (the draft) and drawn over it, until save() sends them all, in order:
// new records first (a parent before its children, a child given its parent's new id), then edits, then removals.
// A panel says which operation saves each kind of change (update, add, remove); the model says whether the person's
// roles may run it. A change a panel may not make is refused with the reason.
//
// Context values (pages-extensions.md, core 2a): besides a chosen record ({ entity, from }), the context may hold a plain
// value ({ value: 'string' | 'date' | 'number' | 'range' | [its values] }), set by any panel (set()) and used by a
// panel's where: { status: '{status}' }. Empty, it is no condition, unless it says required.
//
// Paged reads (core 2b): a panel that says read: { pageSize } is read a page at a time. With a source that can
// (readPage and capabilities.page), the page is read from the source, with the where, filters, search and sort the source
// says it can apply (capabilities: { page, sort, search, filters: [ops] }); what it cannot is applied here, to the page
// it gave. Without, the whole list is read as before and paged here. A record chosen that is not on the page is read
// alone (readOne). The draft is kept by record, so a change on one page is kept while another is shown, and saved.
//
// Operations that ask for input (core 2c): an operation's inputs (the model's: { name, property?, required?, title? })
// are a form, form(op, key), each field drawn by the control its property gives; checked before it is sent
// (checkInput), and run() refuses what does not pass. Who may (core 2d): the application may decide, authorize({ roles,
// entity, operation, record }, byModel), each operation and, where there is one, each record; else the model's roles.
import { controlFor } from './controls.js';
import { Measures } from './measures.js';
import { Extensions } from './extensions.js';
import { newCorrelationId, correlationOf } from './correlation.js';

// Filters (mde specs/design/framework/pages-by-convention.md#search-and-filters): a Filter panel's criteria, each kept in
// the page's context by its name, narrowing the panels it applies to. Empty: no condition.
export const FILTER_OPS = ['equals', 'contains', 'from', 'to', 'in'];
const filtersOf = page => Object.entries(page.panels ?? {}).filter(([, x]) => x.type === 'Filter');
const filterName = x => x.name ?? x.field;

// A Filter panel's search beyond its fixed filters (pages-extensions.md, search 1): a quick search over the fields it
// names (`search: [fields]`), and criteria a person adds on any field (`more: true`), each kept in the address under
// one name: q (or `searchName`), and more (or `moreName`) as field~op~value;field~op~value.
export class FilterCriteria {
    static searchName(f) { return f.searchName ?? 'q'; }
    static moreName(f) { return f.moreName ?? 'more'; }
    /** The names a Filter panel keeps in the address. */
    static names(f) {
        return [...(f.filters ?? []).map(filterName), ...(f.search ? [FilterCriteria.searchName(f)] : []), ...(f.more ? [FilterCriteria.moreName(f)] : [])];
    }
    /** The More criteria from their address value: [{ field, op, value }]. */
    static parse(text) {
        return String(text ?? '').split(';').filter(Boolean).map(part => {
            const [field, op, value] = part.split('~').map(decodeURIComponent);
            return { field, op: FILTER_OPS.includes(op) ? op : 'equals', value: value ?? '' };
        }).filter(c => c.field && c.value !== '');
    }
    /** The More criteria as their address value ('' for none). */
    static format(list) {
        return list.filter(c => c.field && c.value !== '').map(c => [c.field, c.op, c.value].map(encodeURIComponent).join('~')).join(';');
    }
}

/** Every name the page keeps in its address: its context (what is chosen) and its filters. */
export function contextNames(page) {
    return [...new Set([...Object.keys(page.context ?? {}), ...filtersOf(page).flatMap(([, x]) => FilterCriteria.names(x))])];
}
/** Whether a Filter panel narrows this panel: those it names, else every panel of its entity that draws records (a
 *  List, Measures, a registered type such as a board), not a Detail. */
const appliesTo = (f, name, p) => (f.applies ? f.applies.includes(name)
    : f.entity === p.entity && p.type !== 'Detail' && p.type !== 'Filter' && Extensions.shared.drawsRows(p.type));
const num = v => (v !== '' && v != null && !Number.isNaN(Number(v)) ? Number(v) : null);
/** Whether a record's value meets one criterion. */
export function meets(value, op, wanted) {
    const values = Array.isArray(value) ? value : [value];
    const text = v => String(v ?? '');
    const cmp = (a, b) => { const x = num(a), y = num(b); return x !== null && y !== null ? x - y : text(a).localeCompare(text(b)); };
    switch (op ?? 'equals') {
        case 'contains': return values.some(v => text(v).toLowerCase().includes(wanted.toLowerCase()));
        case 'from': return values.some(v => v != null && v !== '' && cmp(v, wanted) >= 0);
        case 'to': return values.some(v => v != null && v !== '' && cmp(v, wanted) <= 0);
        case 'in': { const set = wanted.split(',').map(s => s.trim()).filter(Boolean); return values.some(v => set.includes(text(v))); }
        default: return values.some(v => text(v) === wanted);
    }
}

const CHART_GROUPS = 8;   // a chart's groups: past these, the smallest fold into Other (one hue each, never cycled)
const roleName = r => String(r).replace(/^\{\{role:(.*)\}\}$/, '$1');
const blank = () => ({ changes: [], created: [], removed: [] });

/** A panel read a page at a time (read: { pageSize }): its page size, else 0. */
export const pageSizeOf = p => (Number(p?.read?.pageSize) > 0 ? Math.floor(Number(p.read.pageSize)) : 0);
/** The kinds of plain value a context may declare (beside a record chosen, { entity, from }). */
export const CONTEXT_VALUES = ['string', 'date', 'number', 'range'];
/** Whether a record's value is in a range "from..to" (either end may be empty). */
export function inRange(value, range) {
    const [lo, hi] = String(range ?? '').split('..');
    return (!lo || meets(value, 'from', lo)) && (!hi || meets(value, 'to', hi));
}
/** Rows sorted by a field ({ field, dir }): numbers as numbers, empty last, either way. */
export function sortRows(rows, sort, valueOf = (r, f) => r?.[f]) {
    if (!sort?.field) return rows;
    return [...rows].sort((a, b) => {
        const x = valueOf(a, sort.field), y = valueOf(b, sort.field);
        const none = v => v == null || v === '';
        if (none(x) || none(y)) return none(x) && none(y) ? 0 : none(x) ? 1 : -1;     // empty last, either way
        const c = String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
        return sort.dir === 'desc' ? -c : c;
    });
}

export function createPage(page, model, { read, operate, readPage, readOne, capabilities = {}, roles = [], authorize = null }) {
    // a user action's correlation ID, given to the source with each call it makes (src/correlation.js)
    const act = correlationId => ({ correlationId: correlationId ?? newCorrelationId() });
    let data = null, context = {}, reads = 0, pageReads = 0, draft = blank(), made = 0;
    // paged panels: name → { offset, key, base, records, total, loading, error, refused, seq }; records read alone: from → [records]
    const paged = {}, extra = {}, asked = new Set(), listeners = new Set(), inflight = new Set(), shownAs = {};
    const notify = () => { for (const f of listeners) f(); };
    const server = p => !!(pageSizeOf(p) && readPage && capabilities.page);
    const serverFroms = () => new Set(Object.values(page.panels ?? {}).filter(server).map(p => p.from));
    const plain = name => { const c = page.context?.[name]; return !!c && !c.from && 'value' in c; };
    const choice = name => !!page.context?.[name]?.from;
    // the Help add-on: each field's description from the model, unless the page turns it off
    const helpOf = prop => (page.addons?.help !== false && prop?.description ? { help: prop.description } : {});

    const keyOf = name => page.context[name].key ?? 'id';
    const opOf = id => Object.values(model.entities).flatMap(e => e.operations).find(x => x.id === id);
    const entityOf = id => Object.entries(model.entities).find(([, e]) => e.operations.some(x => x.id === id)) ?? [null, null];
    // What a person may send: never a system field (a generated key, an audit time, a version), whatever the draft holds.
    const withoutSystem = (op, fields) => {
        const system = new Set((entityOf(op)[1]?.properties ?? []).filter(p => p.system).map(p => p.field));
        return system.size ? Object.fromEntries(Object.entries(fields).filter(([k]) => !system.has(k))) : fields;
    };
    // An operation open to every role says so with "*" (an entity the application's authorization does not name).
    const byModel = op => { const o = opOf(op); return !!o && (!roles.length || o.roles.includes('*') || o.roles.map(roleName).some(r => roles.includes(r))); };
    // Whether the person may run it, on this record if there is one: the application's answer, else the model's.
    // { ok, why }; the UI only shows and hides, the server still decides.
    // A state change is offered only from the states it leaves, exactly as the model's transitions name them (Submit from
    // Draft), on a record whose state the entity keeps; any other operation, or a record not saved yet, is not held by its
    // state. Nothing is matched loosely: a state the data spells otherwise is the design's to correct.
    const inState = (op, record) => {
        const e = entityOf(op)[1];
        if (!record || record._new || !e?.stateField) return { ok: true };
        const changes = (e.transitions ?? []).filter(t => t.operation === op);
        if (!changes.length) return { ok: true };
        const at = record[e.stateField];
        const ok = changes.some(t => !t.from.length || t.from.includes(at));
        return ok ? { ok } : { ok, why: `${opOf(op)?.title ?? op} is not possible while it is ${at}: only from ${[...new Set(changes.flatMap(t => t.from))].join(', ')}` };
    };
    const decide = (op, record = null) => {
        const state = inState(op, record);
        if (!state.ok) return state;
        const model_ = byModel(op);
        if (!authorize || !opOf(op)) return { ok: model_, why: model_ ? '' : `${op} is not for your roles (${roles.join(', ')})` };
        const r = authorize({ roles, entity: entityOf(op)[0], operation: op, record }, model_);
        const ok = typeof r === 'object' && r !== null ? !!r.ok : !!r;
        return { ok, why: ok ? '' : (typeof r === 'object' && r?.why) || `${op}: not allowed${record ? ' on this record' : ''}` };
    };
    const can = (op, record) => decide(op, record).ok;
    const isNew = key => /^new-\d+$/.test(String(key));

    // the page data as read: the page's one read, with the pages of paged panels and the records read alone
    let based = null;
    function base() {
        if (based) return based;
        const d = { ...(data ?? {}) };
        const add = (from, records) => {
            if (!from || !records?.length) return;
            const have = new Set((d[from] ?? []).map(r => String(r?.id)));
            d[from] = [...(d[from] ?? []), ...records.filter(r => !have.has(String(r?.id)))];
        };
        for (const [name, s] of Object.entries(paged)) add(page.panels?.[name]?.from, s.records);
        for (const [from, records] of Object.entries(extra)) add(from, records);
        return (based = d);
    }
    // the page data as people see it now: what was read, with the draft's changes over it
    let shown = null;
    function current() {
        if (shown) return shown;
        const d = structuredClone(base());
        for (const c of draft.created) (d[c.from] ??= []).push({ ...c.record, id: c.key, _new: true });
        for (const c of draft.changes) { const r = d[c.from]?.find(x => String(x.id) === String(c.id)); if (r) Object.assign(r, c.fields); }
        for (const c of draft.created) for (const l of c.links) {         // a new child follows its parent as it is now
            const parent = d[page.context[l.context].from]?.find(r => String(r[keyOf(l.context)]) === String(l.key));
            const mine = d[c.from].find(r => r.id === c.key);
            if (parent && mine) mine[l.field] = parent[l.of];
        }
        for (const r of draft.removed) { const x = d[r.from]?.find(y => String(y.id) === String(r.id)); if (x) x._removed = true; }
        return (shown = d);
    }
    const changed = () => { shown = null; };
    const rebased = () => { based = null; shown = null; };
    const chosen = name => (choice(name) ? (current()[page.context[name].from] ?? []).find(r => String(r[keyOf(name)]) === String(context[name])) : undefined);
    const fill = v => String(v).replace(/\{([\w-]+)(?:\.([\w-]+))?\}/g, (_, name, field) => field ? chosen(name)?.[field] ?? '' : context[name] ?? '');
    const value = (row, field) => field === '.' ? row : row?.[field];
    // a link to another entity: the records to choose from, where the page says its list is (lookups), by the value kept
    // With a `label`, each choice keeps its value and shows its label ({ value, label }: a record's id, its name).
    const lookup = entity => {
        const l = page.lookups?.[entity], rows = l && current()[l.from];
        if (!Array.isArray(rows)) return null;
        const live = rows.filter(r => !r._removed);
        return l.label
            ? live.map(r => ({ value: String(r[l.value] ?? ''), label: String(r[l.label] ?? r[l.value] ?? '') })).filter(o => o.value)
            : live.map(r => String(r[l.value] ?? '')).filter(Boolean);
    };
    // one condition of a panel's where: a context value, a chosen record's field, or a constant
    const plainIn = v => { const m = /^\{([\w-]+)\}$/.exec(String(v)); return m && plain(m[1]) ? m[1] : null; };
    const holds = (r, f, v) => {
        const n = plainIn(v);
        if (!n) return String(r[f]) === fill(v);
        const want = context[n];
        if (want == null || want === '') return true;                       // an empty value is no condition
        return page.context[n].value === 'range' ? inRange(r[f], want) : [].concat(r[f]).some(x => String(x) === String(want));
    };
    const rowsOf = p => (current()[p.from] ?? []).filter(r => Object.entries(p.where ?? {}).every(([f, v]) => holds(r, f, v)));
    // a panel's rows as the filters that apply to it leave them (a filter with no value narrows nothing)
    const criteriaOf = (name, p) => {
        const applying = filtersOf(page).filter(([, f]) => appliesTo(f, name, p)).map(([, f]) => f);
        const criteria = [
            ...applying.flatMap(f => f.filters ?? []).map(x => ({ field: x.field, op: (x.chips ? 'in' : x.op) ?? 'equals', wanted: context[filterName(x)] })),   // chips: any of those ticked
            ...applying.flatMap(f => FilterCriteria.parse(f.more ? context[FilterCriteria.moreName(f)] : '')).map(c => ({ field: c.field, op: c.op, wanted: c.value })),
        ].filter(x => x.wanted != null && x.wanted !== '');
        // a quick search: every word somewhere in the fields it names
        const searches = applying.filter(f => f.search && context[FilterCriteria.searchName(f)])
            .map(f => ({ fields: f.search, text: String(context[FilterCriteria.searchName(f)]), words: String(context[FilterCriteria.searchName(f)]).toLowerCase().split(/\s+/).filter(Boolean) }));
        return { criteria, searches };
    };
    // the source's part (taken: what it applied to a page it gave) is not applied again
    const narrowed = (name, p, rows, taken = null) => {
        let { criteria, searches } = criteriaOf(name, p);
        if (taken) { criteria = criteria.filter(x => !taken.ops.includes(x.op)); if (taken.search) searches = []; }
        const found = r => searches.every(s => { const text = s.fields.map(x => [].concat(r?.[x] ?? '').join(' ')).join(' ').toLowerCase(); return s.words.every(w => text.includes(w)); });
        return criteria.length || searches.length ? rows.filter(r => criteria.every(x => meets(r?.[x.field], x.op, String(x.wanted))) && found(r)) : rows;
    };

    // Which change a panel may make: the operation it names for it, and the person's roles. { ok, op, why }
    function right(p, kind) {
        const op = p[kind] ?? (kind === 'update' ? (p.operations ?? []).find(o => /\.update$/.test(o)) : null);
        if (!op) return { ok: false, why: `this panel names no operation to ${kind === 'update' ? 'edit' : kind} with` };
        if (!opOf(op)) return { ok: false, op, why: `the model has no operation ${op}` };
        const d = decide(op);
        if (!d.ok) return { ok: false, op, why: d.why };
        return { ok: true, op };
    }
    // the same for one record (the application's authorize may answer per record)
    const rightOn = (p, kind, record) => {
        const r = right(p, kind);
        if (!r.ok || !authorize || !record) return r;
        const d = decide(r.op, record);
        return d.ok ? r : { ok: false, op: r.op, why: d.why };
    };
    const recordOf = (from, key) => (from && key != null ? base()[from]?.find(r => String(r.id) === String(key)) ?? null : null);
    // where the page has an operation's records: the first panel of its entity
    const fromOf = op => Object.values(page.panels ?? {}).find(p => p.entity === entityOf(op)[0])?.from ?? null;
    const refuseOn = (p, kind, key) => { const r = rightOn(p, kind, recordOf(p.from, key)); if (!r.ok) fail(`Not allowed: ${r.why}`); return r.op; };

    // an operation's inputs as a form's fields: each its property's control and choices, its value the record's
    function inputsOf(op, record = null) {
        const [, e] = entityOf(op);
        return (opOf(op)?.inputs ?? []).map(i => {
            const prop = e?.properties.find(q => q.name === (i.property ?? i.name) || (q.field ?? q.name) === i.name);
            const c = prop ? controlFor(prop, e) : { control: i.control ?? 'text' };
            const options = c.control === 'link' ? lookup(c.entity) : c.choices ?? c.values ?? null;
            const field = i.field ?? i.name;
            return { name: i.name, field, label: i.title ?? prop?.title ?? prop?.name ?? i.name, required: !!(i.required ?? prop?.required),
                ...c, ...(options ? { options } : {}), ...helpOf(prop), value: record?.[field] ?? '' };
        });
    }
    // what is wrong with an operation's input, one sentence each: required, a number, a date, one of its choices
    function inputProblems(op, values = {}) {
        const out = [];
        for (const f of inputsOf(op)) {
            const v = values[f.name], empty = v == null || v === '' || (Array.isArray(v) && !v.length);
            if (empty) { if (f.required) out.push(`${f.label} is required`); continue; }
            if (f.control === 'number' && Number.isNaN(Number(v))) out.push(`${f.label} is a number`);
            else if (f.control === 'date' && Number.isNaN(Date.parse(v))) out.push(`${f.label} is a date`);
            else if (f.options || f.values) {
                const allowed = (f.options ?? f.values).map(o => (typeof o === 'object' ? o.value : o));
                if (![].concat(v).every(x => allowed.includes(String(x)))) out.push(`${f.label}: ${v} is not one of the choices`);
            }
        }
        return out;
    }
    // a choice with no record (none yet, or it was removed): the first record. A choice of a list read a page at a time
    // may be on another page: it is kept, and its record read alone when the source can.
    function settle() {
        const pagedFrom = serverFroms();
        for (const name of Object.keys(page.context ?? {})) {
            if (!choice(name)) continue;
            const from = page.context[name].from, was = chosen(name);
            if (was && !was._removed) continue;
            if (pagedFrom.has(from) && context[name] != null && !was) { readAlone(from, context[name], name); continue; }
            context[name] = (current()[from] ?? []).find(r => !r._removed)?.[keyOf(name)] ?? null;
        }
    }
    function readAlone(from, key, name) {
        const at = `${from}/${key}`;
        if (!readOne || keyOf(name) !== 'id' || asked.has(at)) return;
        asked.add(at);
        track((async () => {
            try { const r = await readOne(from, key, act()); if (r) { extra[from] = [...(extra[from] ?? []), r]; rebased(); notify(); } }
            catch { /* not there, or not for these roles: the choice shows nothing */ }
        })());
    }
    function track(promise) { inflight.add(promise); promise.finally(() => inflight.delete(promise)); return promise; }
    async function load(correlationId = newCorrelationId()) {
        data = await read(page.data, act(correlationId)); reads++;
        for (const k of Object.keys(extra)) delete extra[k];
        asked.clear();
        rebased();
        // the pages shown are read again with it (after a Save, the page as saved, never the one before it)
        await Promise.all(Object.entries(paged).filter(([name, s]) => s.q && page.panels?.[name]).map(([name, s]) => fetchPage(name, page.panels[name], s.q, s.key, correlationId)));
        rebased(); settle();
    }

    // A paged panel's query: its where, the filters that apply, its search and sort, as { offset, limit, where, filters,
    // search, sort }; the source gets the parts it can apply (capabilities), the rest is applied here to its page.
    function queryOf(name, p, term, sort) {
        const ops = capabilities.filters ?? [];
        const filters = [];
        for (const [f, v] of Object.entries(p.where ?? {})) {
            const n = plainIn(v);
            if (n) {
                const want = context[n];
                if (want == null || want === '') continue;
                if (page.context[n].value === 'range') { const [lo, hi] = String(want).split('..'); if (lo) filters.push({ field: f, op: 'from', value: lo }); if (hi) filters.push({ field: f, op: 'to', value: hi }); }
                else filters.push({ field: f, op: 'equals', value: String(want) });
            } else filters.push({ field: f, op: 'equals', value: fill(v) });
        }
        const { criteria, searches } = criteriaOf(name, p);
        for (const c of criteria) filters.push({ field: c.field, op: c.op, value: String(c.wanted) });
        const words = [...searches.map(s => ({ fields: s.fields, text: s.text })), ...(term.trim() && p.search ? [{ fields: p.search, text: term.trim() }] : [])];
        return {
            filters: filters.filter(f => ops.includes(f.op)),
            search: capabilities.search ? words : [],
            sort: capabilities.sort && sort?.field ? sort : null,
            here: { ops, search: !!capabilities.search, sort: !capabilities.sort },
        };
    }
    function fetchPage(name, p, q, key, correlationId) {
        const s = paged[name], seq = ++s.seq;
        s.key = key; s.q = q; s.loading = true;
        return track((async () => {
            try {
                const r = await readPage(p.from, { offset: s.offset, limit: pageSizeOf(p), filters: q.filters, search: q.search, sort: q.sort }, act(correlationId));
                if (seq !== s.seq) return;
                // a source that pages by a cursor knows no total: it says whether there is more after this page
                Object.assign(s, { records: r?.rows ?? [], total: r?.total ?? null, more: typeof r?.more === 'boolean' ? r.more : null, error: '', refused: '' });
                pageReads++;
            } catch (e) {
                if (seq !== s.seq) return;
                Object.assign(s, { records: [], total: 0, error: e.message, errorId: correlationOf(e), refused: e.status === 403 ? e.message : '' });
            }
            s.loading = false;
            rebased(); settle(); notify();
        })());
    }
    // A panel's rows, a page at a time: from the source (read when its query changes), or the whole list's paged here.
    function pageOf(name, p, rows, term, sort) {
        const size = pageSizeOf(p);
        const s = paged[name] ??= { offset: 0, key: null, base: null, records: [], total: null, loading: false, error: '', refused: '', seq: 0 };
        if (server(p)) {
            const q = queryOf(name, p, term, sort);
            const baseKey = JSON.stringify([q.filters, q.search, q.sort]);
            if (s.base !== baseKey) { s.base = baseKey; s.offset = 0; }
            const key = JSON.stringify([baseKey, s.offset]);
            if (s.key !== key) fetchPage(name, p, q, key);
            // this page's records as they are now, the new ones first; the source's part is not applied again
            const ids = new Set(s.records.map(r => String(r?.id)));
            const fits = r => Object.entries(p.where ?? {}).every(([f, v]) => holds(r, f, v));      // a new record: as the page's where says
            let mine = rows.filter(r => (r._new && fits(r)) || (!r._new && ids.has(String(r.id))));
            mine = narrowed(name, p, mine, { ops: q.here.ops, search: q.here.search });
            const t = term.trim().toLowerCase();
            if (t && p.search && !q.here.search) mine = mine.filter(r => p.search.map(f => [].concat(r[f] ?? '').join(' ')).join(' ').toLowerCase().includes(t));
            if (q.here.sort) mine = sortRows(mine, sort);
            else { const order = new Map(s.records.map((r, i) => [String(r?.id), i])); mine = [...mine].sort((a, b) => (a._new ? -1 : order.get(String(a.id)) ?? 0) - (b._new ? -1 : order.get(String(b.id)) ?? 0)); }
            return { rows: mine, paging: { offset: s.offset, size, total: s.total, ...(s.more != null ? { more: s.more } : {}), loading: s.loading, error: s.error, ...(s.error && s.errorId ? { errorId: s.errorId } : {}), server: true } };
        }
        const baseKey = JSON.stringify([term, sort, criteriaOf(name, p), p.where && Object.values(p.where).map(fill)]);
        if (s.base !== baseKey) { s.base = baseKey; s.offset = 0; }
        if (s.offset >= rows.length) s.offset = Math.max(0, Math.floor((rows.length - 1) / size) * size);
        return { rows: rows.slice(s.offset, s.offset + size), paging: { offset: s.offset, size, total: rows.length, loading: false, error: '', server: false } };
    }
    const panel = name => page.panels[name] ?? fail(`no panel ${name}`);
    const refuse = (p, kind) => { const r = right(p, kind); if (!r.ok) fail(`Not allowed: ${r.why}`); return r.op; };
    function setField(from, id, field, v, op) {
        const created = draft.created.find(c => c.from === from && c.key === id);
        if (created) { created.record[field] = v; return; }
        let c = draft.changes.find(x => x.from === from && String(x.id) === String(id));
        if (!c) draft.changes.push(c = { from, id, op, fields: {} });
        const was = base()[from]?.find(r => String(r.id) === String(id))?.[field];
        if (JSON.stringify(was) === JSON.stringify(v)) delete c.fields[field]; else c.fields[field] = v;
        if (!Object.keys(c.fields).length) draft.changes = draft.changes.filter(x => x !== c);
    }
    // a panel's items kept in a field of one record (each): that record
    const parentOf = p => rowsOf(p)[0] ?? fail('nothing to add to: no record chosen');

    return {
        /** Open the page at an address (its context: ?employee=e2), reading its data once. */
        async open(address = '') {
            const q = new URLSearchParams(address.replace(/^[^?]*\?/, ''));
            context = Object.fromEntries(contextNames(page).map(n => [n, q.get(n)]));
            await load();
            return this;
        },
        /** The context from an address (the browser's back and forward): nothing read. */
        go(address = '') {
            const q = new URLSearchParams(address.replace(/^[^?]*\?/, ''));
            for (const n of contextNames(page)) context[n] = q.get(n);
            settle();
            return this.address();
        },
        /** A panel's part of the page data, with what to draw for each field and what may be changed. */
        view(name, term, sort) {
            const p = page.panels[name], e = model.entities[p.entity];
            // a panel that reads its own data: nothing of the page's for it
            if (Extensions.shared.ownData(p.type)) return { name, type: p.type, entity: p.entity, ownData: true };
            // the panel's own search and sort, kept: given by the panel that draws the rows, used by others (a title
            // bar's count), so that a view without them is the same page, not another read
            const kept = shownAs[name] ??= { term: '', sort: null };
            if (term === undefined) term = kept.term; else kept.term = term ?? '';
            if (sort === undefined) sort = kept.sort; else kept.sort = sort ?? null;
            // A panel kept in a sequence (`sequence`: the attribute that orders it, sequence_no): in that order until the
            // person sorts by a column; in a tree, children within their parent, as the forest keeps the rows' order.
            if (!sort?.field && p.sequence) sort = { field: p.sequence, dir: 'asc' };
            term ??= '';
            // A dashboard's measures (measures.js), over the panel's records; a group named by its record's label.
            if (p.type === 'Measures') {
                const label = (field, key) => {
                    const prop = e?.properties.find(x => (x.field ?? x.name) === field);
                    const options = prop?.kind === 'relationship' ? lookup(prop.entity) : null;
                    return options?.find(o => typeof o === 'object' && o.value === key)?.label ?? key;
                };
                return { name, type: p.type, entity: p.entity, measures: Measures.of(narrowed(name, p, rowsOf(p)), p.measures, label) };
            }
            // A chart (Chart): the records by a field, each group how many, or the total of a number. Each group keeps its
            // place in the field's own order (its values, or the linked records'), so its colour follows the group, not
            // its rank; past CHART_GROUPS, the smallest fold into Other.
            if (p.type === 'Chart') {
                const prop = q => e?.properties.find(x => (x.field ?? x.name) === q);
                const by = prop(p.by), c = by ? controlFor(by, e) : { control: 'text' };
                const options = c.control === 'link' ? lookup(c.entity) : c.choices ?? null;
                const label = key => options?.find(o => typeof o === 'object' && o.value === key)?.label ?? key;
                const order = (options ?? c.values ?? []).map(o => (typeof o === 'object' ? o.value : o));
                const [m] = Measures.of(narrowed(name, p, rowsOf(p)), [{ title: p.title ?? name, aggregate: p.value ? 'sum' : 'count', attribute: p.value, by: p.by }], (_, k) => label(k));
                const place = k => { const i = order.indexOf(k); return i < 0 ? order.length + 1 : i; };
                let groups = (m.groups ?? []).map(g => ({ ...g, label: g.key === '' ? '—' : g.label, value: g.value ?? 0 }));
                if (groups.length > CHART_GROUPS) {
                    const kept = groups.slice(0, CHART_GROUPS - 1), rest = groups.slice(CHART_GROUPS - 1);
                    groups = [...kept, { key: '\u0000other', label: `Other (${rest.length})`, value: rest.reduce((n, g) => n + g.value, 0), other: true }];
                }
                // a colour slot per group, by its place in the field's order (Other: none, drawn grey)
                const slots = [...groups].filter(g => !g.other).sort((a, b) => place(a.key) - place(b.key) || String(a.label).localeCompare(String(b.label)));
                groups = groups.map(g => ({ ...g, slot: g.other ? null : slots.indexOf(g) }));
                return { name, type: p.type, entity: p.entity, by: by?.title ?? p.by, measure: p.value ? `Total of ${prop(p.value)?.title ?? p.value}` : 'How many',
                    total: m.value ?? 0, groups, display: p.display === 'pie' ? 'pie' : 'bar' };
            }
            // A Filter panel: its criteria, each with its control (from its property), its choices, and its value now.
            if (p.type === 'Filter') {
                const filters = (p.filters ?? []).map(x => {
                    const prop = e?.properties.find(q => q.name === x.property || (q.field ?? q.name) === x.field);
                    const c = x.op === 'contains' || x.op === 'in' || !prop ? { control: 'text' } : controlFor(prop, e);
                    const options = c.control === 'link' ? lookup(c.entity) : c.choices ?? c.values ?? null;
                    return { name: filterName(x), field: x.field, label: x.title ?? prop?.title ?? x.field, op: x.chips ? 'in' : x.op ?? 'equals', ...(x.chips ? { chips: true } : {}), ...c, ...(options ? { options } : {}), ...helpOf(prop), value: context[filterName(x)] ?? '' };
                });
                // every field a person may add a criterion on (More): its control and choices, as a fixed filter's
                const fieldOf = prop => {
                    const c = controlFor(prop, e), options = c.control === 'link' ? lookup(c.entity) : c.choices ?? c.values ?? null;
                    return { field: prop.field ?? prop.name, label: prop.title ?? prop.name, ...c, ...(options ? { options } : {}), ...helpOf(prop) };
                };
                const more = p.more ? {
                    name: FilterCriteria.moreName(p),
                    fields: (e?.properties ?? []).filter(q => !['object', 'list'].includes(q.type)).map(fieldOf),
                    criteria: FilterCriteria.parse(context[FilterCriteria.moreName(p)]),
                } : null;
                const search = p.search ? { name: FilterCriteria.searchName(p), fields: p.search, value: context[FilterCriteria.searchName(p)] ?? '' } : null;
                const active = filters.filter(f => f.value !== '').length + (more?.criteria.length ?? 0) + (search?.value ? 1 : 0);
                return { name, type: p.type, entity: p.entity, filters, search, more, active };
            }
            let rows, parent = null, paging = null;
            // read by the source: its page as it gave it (its where applied there, not again here), and the new records
            if (pageSizeOf(p) && !p.each && p.type !== 'Detail' && server(p)) ({ rows, paging } = pageOf(name, p, current()[p.from] ?? [], term, sort));
            else {
                rows = narrowed(name, p, rowsOf(p));
                if (p.each) { parent = rows[0] ?? null; rows = rows.flatMap(r => r[p.each] ?? []); }
                const t = term.trim().toLowerCase();
                if (t && p.search) rows = rows.filter(r => p.search.map(f => [].concat(r[f] ?? '').join(' ')).join(' ').toLowerCase().includes(t));
                if (p.type !== 'Detail') rows = sortRows(rows, sort, value);
                if (pageSizeOf(p) && !p.each && p.type !== 'Detail') ({ rows, paging } = pageOf(name, p, rows, term, sort));
            }
            const bound = Object.keys(p.where ?? {});
            const fields = (p.select ?? []).map(s => {
                const prop = e?.properties.find(x => x.name === s.property);
                const c = prop ? controlFor(prop, e) : { control: 'text' };
                // a column or field the page draws with another control (a registered one: core 1, controls)
                const f = { field: s.field, label: s.title ?? s.property, edit: !!s.edit && !prop?.system, bound: bound.includes(s.field), ...(prop?.system ? { system: true } : {}), ...c, ...(s.control ? { control: s.control, given: c.control } : {}), ...helpOf(prop) };
                const options = (c.control === 'link') && lookup(f.entity);
                return options ? { ...f, options } : f;
            });
            const values = r => Object.fromEntries(fields.map(f => [f.field, value(r, f.field)]));
            const actions = (p.operations ?? []).filter(op => !/\.read(-|$)/.test(op) && !/\.update$/.test(op) && can(op));
            const may = { update: right(p, 'update'), add: right(p, 'add'), remove: right(p, 'remove') };
            // List hooks (core 1): operations above the list (toolbar) and on each row (rowActions); its empty message
            const hooks = { ...(p.toolbar ? { toolbar: p.toolbar.filter(op => can(op)) } : {}), ...(p.empty ? { empty: p.empty } : {}) };
            // its records moved up and down (page.move) when it is in its sequence's order and the person may update them
            const reorder = !!p.sequence && sort?.field === p.sequence && sort.dir !== 'desc' && may.update.ok && !p.each;
            // a tree's records moved under another parent (page.reparent) when the person may update them
            const reparent = p.type === 'Tree' && !!p.parent && may.update.ok;
            const head = { name, type: p.type, entity: p.entity, fields, actions, may, each: !!p.each, parent: parent?.id ?? null,
                ...(reorder ? { reorder: true } : {}), ...(reparent ? { reparent: true } : {}), ...hooks };
            // the application's authorize may answer per record: each row's own rights, a Detail's for its record
            const own = r => (authorize && !p.each && r && !r._new ? { may: { update: rightOn(p, 'update', r).ok, remove: rightOn(p, 'remove', r).ok } } : {});
            const row = r => ({ key: p.each ? r : r?.id ?? r, values: values(r), isNew: !p.each && !!r?._new, removed: !p.each && !!r?._removed,
                chosen: !!p.chooses && String(r[keyOf(p.chooses)]) === String(context[p.chooses]), ...own(r),
                ...(p.rowActions && !p.each && r && !r._new ? { actions: p.rowActions.filter(op => can(op, r)) } : {}) });
            if (p.type === 'Detail') {
                const r = rows.find(x => !x._removed);
                const mine = authorize && r && !r._new ? { may: { update: rightOn(p, 'update', r), add: may.add, remove: rightOn(p, 'remove', r) }, actions: actions.filter(op => can(op, r)) }
                    : r && !r._new ? { actions: actions.filter(op => inState(op, r).ok) } : {};
                return { ...head, ...mine, record: r ? values(r) : null, key: r?.id ?? null, isNew: !!r?._new };
            }
            return { ...head, rows: rows.map(row), ...(paging ? { paging } : {}) };
        },
        /** A panel with nothing to show now (OWF B30): its part depends on a choice there is none of, or a Detail with no
         *  record. A list with no rows still has something to say ("None."). */
        nothing(name) {
            const p = page.panels[name];
            if (!p) return true;
            if (data?._refused?.[p.from] || paged[name]?.refused) return true;   // a list the person's roles may not read (403)
            if (p.type === 'Measures' || p.type === 'Filter' || p.type === 'Chart') return false; // a measure of none is 0; a filter always has its fields
            if (Extensions.shared.ownData(p.type)) return false;                 // it reads its own
            const needs = Object.values(p.where ?? {}).flatMap(v => [...String(v).matchAll(/\{([\w-]+)/g)].map(m => m[1]))
                .filter(n => !plain(n) || page.context[n].required);            // an empty plain value is no condition
            if (needs.some(n => context[n] == null)) return true;
            return p.type === 'Detail' && !this.view(name).record;
        },
        /** A filter's value set (empty: no condition): the context changes, nothing is read; the new address. */
        filter(name, value) { context[name] = value === '' || value == null ? null : String(value); changed(); return this.address(); },
        /** Every filter of a Filter panel emptied; the new address. */
        clearFilters(panelName) { for (const n of FilterCriteria.names(panel(panelName))) context[n] = null; changed(); return this.address(); },
        /** A row chosen in a panel that chooses: the context changes, nothing is read; the new address. */
        choose(name, key) { context[name] = key; changed(); return this.address(); },
        /** A context value set by any panel (a status, a date range "from..to", a diagram's element), or a choice; empty
         *  clears it. One of a declared list of values only. The new address. */
        set(name, v) {
            if (!contextNames(page).includes(name)) fail(`${name} is not in the page's context`);
            const c = page.context?.[name], x = v === '' || v == null ? null : String(v);
            if (x != null && Array.isArray(c?.value) && !c.value.includes(x)) fail(`${name}: ${x} is not one of ${c.value.join(', ')}`);
            context[name] = x; changed();
            if (choice(name)) settle();
            return this.address();
        },
        /** An operation's form: its inputs, each with its control, choices and the record's value now; null when it
         *  asks for none. { op, title, fields, own } (own: the application's form for it, registered). */
        form(op, key = null, from = null) {
            const o = opOf(op) ?? fail(`the model has no operation ${op}`);
            const record = recordOf(from ?? fromOf(op), key);
            const own = Extensions.shared.form(op);
            if (!o.inputs?.length && !own) return null;
            return { op, title: o.title ?? op.split('.').pop().replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()), fields: inputsOf(op, record), own: !!own };
        },
        /** What is wrong with an operation's input, before it is sent: [] when nothing. */
        checkInput: (op, values) => inputProblems(op, values),
        /** Whether the person may run an operation, on a record if given: { ok, why } (the application's authorize, else
         *  the model's roles). */
        may(op, key = null, from = null) { return decide(op, recordOf(from ?? fromOf(op), key)); },
        /** A paged panel shown from another record (0, the size, twice the size…); the next view reads it if need be. */
        pageTo(name, offset) {
            const p = panel(name), size = pageSizeOf(p) || fail(`${name} is not read a page at a time`);
            const s = paged[name] ?? fail(`${name} is not drawn yet`);
            s.offset = Math.max(0, Math.floor(Number(offset) / size) * size);
            changed();
        },
        /** Called when something read later (a page, a record read alone) has come: the page draws again. Returns the
         *  way to stop. */
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        /** Once every read under way has come (tests, and a Save that waits for its page). */
        async settled() { while (inflight.size) await Promise.all([...inflight]); },

        /** A field of a record changed in a panel: kept in the draft. A new record's fields are all its own to set. */
        edit(name, key, field, v) {
            const p = panel(name);
            if (!isNew(key)) {
                const op = refuseOn(p, 'update', key);
                if (!(p.select ?? []).some(s => s.field === field && s.edit)) fail(`Not allowed: ${field} is not to be edited in this panel`);
                setField(p.from, key, field, v, op);
            } else setField(p.from, key, field, v);
            changed();
        },
        /** A record of a panel kept in a sequence moved one place up (-1) or down (1): among its siblings in a tree, else
         *  among the panel's records. Its new place is kept in the sequence attribute, in the draft, as any edit, and
         *  written by Save through the entity's update (its rights and rules). The two values swapped when they differ;
         *  else the records renumbered 1, 2, 3 … in their new order. */
        move(name, key, step) {
            const p = panel(name);
            if (!p.sequence) fail('This panel keeps no order of its own');
            const parentKey = r => { const v = p.parent ? r?.[p.parent] : null; return v && typeof v === 'object' ? v.id : v ?? ''; };
            let rows = narrowed(name, p, rowsOf(p)).filter(r => !r._removed && !r._new);
            const me = rows.find(r => String(r.id) === String(key)) ?? fail(`no record ${key} in ${name}`);
            if (p.parent) rows = rows.filter(r => String(parentKey(r)) === String(parentKey(me)));
            rows = sortRows(rows, { field: p.sequence, dir: 'asc' }, value);
            const at = rows.indexOf(me), to = at + Math.sign(step);
            if (to < 0 || to >= rows.length) return;
            const order = [...rows]; [order[at], order[to]] = [order[to], order[at]];
            const seq = r => Number(value(r, p.sequence));
            const a = seq(me), b = seq(rows[to]);
            const writes = Number.isFinite(a) && Number.isFinite(b) && a !== b
                ? [[me, b], [rows[to], a]]
                : order.map((r, i) => [r, i + 1]).filter(([r, n]) => seq(r) !== n);
            for (const [r, n] of writes) setField(p.from, r.id, p.sequence, n, refuseOn(p, 'update', r.id));
            changed();
        },
        /** A tree's record moved under another parent (`to`: its key; null or '' for the top level), placed last among its
         *  new siblings when the panel keeps a sequence. Kept in the draft and written by Save through the entity's
         *  update, as any edit; never under itself or one of its own descendants (the hierarchy refuses a cycle too). */
        reparent(name, key, to) {
            const p = panel(name);
            if (!p.parent) fail('This panel is no tree');
            const parentKey = r => { const v = r?.[p.parent]; return v && typeof v === 'object' ? v.id : v ?? ''; };
            const rows = narrowed(name, p, rowsOf(p)).filter(r => !r._removed);
            const byKey = new Map(rows.map(r => [String(r.id), r]));
            const me = byKey.get(String(key)) ?? fail(`no record ${key} in ${name}`);
            const target = to == null || to === '' ? '' : String(to);
            if (String(parentKey(me)) === target) return;
            for (let at = target, seen = new Set(); at && !seen.has(at); at = String(parentKey(byKey.get(at)) ?? '')) {
                if (at === String(key)) fail('A record can\'t be placed under itself or one of its own descendants');
                seen.add(at);
            }
            const op = refuseOn(p, 'update', me.id);
            setField(p.from, me.id, p.parent, target === '' ? null : target, op);
            if (p.sequence) {
                const last = Math.max(0, ...rows.filter(r => r !== me && String(parentKey(r)) === target).map(r => Number(value(r, p.sequence))).filter(Number.isFinite));
                setField(p.from, me.id, p.sequence, last + 1, op);
            }
            changed();
        },
        /** A record added in a panel, kept in the draft: its fields bound to the context set from it (a child gets its
         *  parent's), the rest from values. In a panel of items (each): the item added to its record. The new key. */
        add(name, values = {}) {
            const p = panel(name), op = refuse(p, 'add');
            if (p.each) {
                const r = parentOf(p), item = values['.'] ?? fail('nothing to add');
                if ((r[p.each] ?? []).includes(item)) fail(`${item} is there already`);
                setField(p.from, r.id, p.each, [...(r[p.each] ?? []), item], op);
                changed();
                return item;
            }
            const key = `new-${++made}`, links = [];
            const e = model.entities[p.entity];
            const first = s => { const prop = e?.properties.find(x => x.name === s.property); return prop ? controlFor(prop, e).values?.[0] ?? '' : ''; };
            const record = Object.fromEntries((p.select ?? []).filter(s => s.field !== '.').map(s => [s.field, first(s)]));
            for (const [f, v] of Object.entries(p.where ?? {})) {
                const m = /^\{([\w-]+)(?:\.([\w-]+))?\}$/.exec(String(v));
                if (m) links.push({ field: f, context: m[1], key: context[m[1]], of: m[2] ?? keyOf(m[1]) });
                record[f] = fill(v);
            }
            draft.created.push({ from: p.from, key, op, record: { ...record, ...values }, links, panel: name });
            changed();
            if (p.chooses) context[p.chooses] = key;
            return key;
        },
        /** A record removed in a panel (drawn struck through until saved), or an item taken from its record. A new record
         *  is simply dropped, with what was added under it. */
        remove(name, key) {
            const p = panel(name);
            if (p.each) {
                const op = refuse(p, 'remove'), r = parentOf(p);
                setField(p.from, r.id, p.each, (r[p.each] ?? []).filter(x => x !== key), op);
            } else if (isNew(key)) {
                draft.created = draft.created.filter(c => c.key !== key && !c.links.some(l => l.key === key));
            } else {
                const op = refuseOn(p, 'remove', key);
                if (!draft.removed.some(r => r.from === p.from && String(r.id) === String(key))) draft.removed.push({ from: p.from, id: key, op });
            }
            changed();
            settle();
        },
        /** A removal taken back. */
        restore(name, key) { const p = panel(name); draft.removed = draft.removed.filter(r => !(r.from === p.from && String(r.id) === String(key))); changed(); },
        /** What is not saved yet, one sentence each. */
        pending() {
            const label = (from, id) => { const r = current()[from]?.find(x => String(x.id) === String(id)); return r?.preferredName ?? r?.name ?? r?.projectName ?? id; };
            return [
                ...draft.created.map(c => `new in ${c.from}: ${Object.values(c.record).filter(Boolean).join(', ') || '(empty)'}`),
                ...draft.changes.map(c => `${label(c.from, c.id)}: ${Object.keys(c.fields).join(', ')} changed`),
                ...draft.removed.map(r => `${label(r.from, r.id)} removed from ${r.from}`),
            ];
        },
        get dirty() { return draft.created.length + draft.changes.length + draft.removed.length > 0; },
        /** Every change thrown away. */
        discard() { draft = blank(); changed(); settle(); },
        /** Every change sent, in order; then the page data read again. One refused: the ones before it are saved, it and
         *  the rest stay in the draft, and the reason is thrown. */
        async save() {
            const sent = {}, id = newCorrelationId();            // one action: every call it makes, and the read after                                      // a new record's key → what was sent, with the id given
            try {
                let waited = 0;
                while (draft.created.length) {
                    const c = draft.created[0];
                    if (c.links.some(l => isNew(l.key) && !sent[l.key])) {             // its parent first
                        if (++waited > draft.created.length) fail('new records wait on each other');
                        draft.created.push(draft.created.shift()); continue;
                    }
                    const record = { ...c.record };
                    for (const l of c.links) {                    // a child: its parent's values as they are now
                        const parent = isNew(l.key) ? sent[l.key]
                            : current()[page.context[l.context].from]?.find(r => String(r[keyOf(l.context)]) === String(l.key));
                        if (parent) record[l.field] = parent[l.of];
                    }
                    const r = await operate(c.op, { action: 'create', from: c.from, record: withoutSystem(c.op, record) }, act(id));
                    sent[c.key] = { ...record, id: r?.id ?? c.key };
                    for (const n of Object.keys(context)) if (context[n] === c.key) context[n] = sent[c.key].id;
                    draft.created.shift(); waited = 0; changed();
                }
                while (draft.changes.length) {
                    const c = draft.changes[0];
                    await operate(c.op, { action: 'update', from: c.from, id: c.id, changes: withoutSystem(c.op, c.fields) }, act(id));
                    draft.changes.shift(); changed();
                }
                while (draft.removed.length) {
                    const r = draft.removed[0];
                    await operate(r.op, { action: 'remove', from: r.from, id: r.id }, act(id));
                    draft.removed.shift(); changed();
                }
            } finally { await load(id); }
        },
        /** An operation, then the page data read again (the choice kept while it is there). */
        async run(op, args = {}) {
            const d = decide(op, recordOf(fromOf(op), args.id));
            if (!d.ok) throw new Error(`not allowed: ${d.why}`);
            const problems = inputProblems(op, args);
            if (problems.length) throw new Error(`Not sent: ${problems.join('; ')}`);
            const id = newCorrelationId();
            const result = await operate(op, args, act(id));
            await load(id);
            return result;
        },
        /** The page data's shape, for the panel editor: each list's fields, and which of them hold lists. */
        shape() {
            return Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => Array.isArray(v)).map(([k, rows]) => {
                const fields = [...new Set(rows.flatMap(r => r && typeof r === 'object' ? Object.keys(r) : []))];
                return [k, { fields, lists: fields.filter(f => rows.some(r => Array.isArray(r?.[f]))) }];
            }));
        },
        /** The page data as read (the panel editor checks a panel against it). */
        sample: () => data,
        /** The panels changed (the panel editor's preview): the data stays, nothing is read. */
        usePanels(panels) { page = { ...page, panels }; changed(); settle(); },
        address() { return '?' + new URLSearchParams(Object.entries(context).filter(([, v]) => v != null)).toString(); },
        get context() { return { ...context }; },
        /** What is not saved yet, as it is kept: { created, changes, removed } (a copy: for the Workbench, through the embedded application's bridge). */
        drafted: () => structuredClone(draft),
        get reads() { return reads; },
        /** How many pages were read from the source (paged panels). */
        get pageReads() { return pageReads; },
        get roles() { return roles; },
    };
}

function fail(message) { throw new Error(message); }
