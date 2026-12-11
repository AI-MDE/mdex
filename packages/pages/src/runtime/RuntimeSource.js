// Where a page's data comes from and its operations go, on the MDE runtime (mdex packages/runtime): its one REST API,
// the same for every application, so no application writes a source of its own (sources.js wrote one per API).
//
//   read()             the page data: each list the page names (its panels' and lookups' `from`, an entity), as
//                      GET /api/<Entity>, by the entity's name: { <Entity>: [records] }. A list the person's roles may
//                      not read (403) is left out, its reason kept in `_refused`: { <Entity>: reason }; its panels show
//                      nothing and the rest of the page is drawn. Any other failure fails the read.
//   operate(op, args)  a change the page sends (action: create, update, remove, on one of its lists) as
//                      POST /api/<Entity>, PATCH or DELETE /api/<Entity>/<id>; any other operation (<Entity>.<operation>:
//                      a transition, a custom one) as POST /api/<Entity>/<operation> { id, ... }
//   describe(op, args) the request operate() would send, without sending it: { method, path, body } (the page's
//                      Workbench shows what Save will send)
//   calls              the requests made, newest last (the last CALLS_KEPT): { at, method, path, status, ms, body }
//
// The runtime is the page's own origin (it serves the pages); `headers` carry who is calling when there are no logins
// (x-role), and a session cookie goes with every request.
import { Extensions } from '../extensions.js';
import { newCorrelationId } from '../correlation.js';

const CALLS_KEPT = 50;

export class RuntimeSource {
    /** A source for one page: the lists it reads are its panels' and its lookups'. */
    static forPage(page, { origin = '', headers = {}, fetchImpl, mayRead = () => true } = {}) {
        // a panel that reads its own data (a registered type with ownData) is not the page's to read
        const lists = new Set([...Object.values(page.panels ?? {}).filter(p => !Extensions.shared.ownData(p.type)).map(p => p.from), ...Object.values(page.lookups ?? {}).map(l => l.from)].filter(Boolean));
        // a list the person's roles may not read, as the model's grants say, is not asked for: refused already, as a 403 is
        const unread = [...lists].filter(entity => !mayRead(entity));
        return new RuntimeSource({ lists: [...lists].filter(entity => mayRead(entity)), unread, origin, headers, fetchImpl });
    }

    constructor({ lists, unread = [], origin = '', headers = {}, fetchImpl = (...a) => fetch(...a) }) {
        this.lists = lists;
        /** The lists not read because the person's roles may not read them (the model's grants): left out, as a 403's. */
        this.unread = unread;
        this.origin = origin;
        this.headers = headers;
        this.fetchImpl = fetchImpl;
        this.calls = [];
        // The orchestrator calls these as functions, not methods.
        this.read = this.read.bind(this);
        this.operate = this.operate.bind(this);
    }

    async read(data, { correlationId } = {}) {
        const id = correlationId ?? newCorrelationId();     // one read: every list of the page under one ID
        const refused = Object.fromEntries(this.unread.map(entity => [entity, `your roles may not read ${entity}`]));
        const lists = await Promise.all(this.lists.map(async entity => {
            try { return [entity, await this.#call('GET', `/api/${encodeURIComponent(entity)}`, undefined, id)]; }
            catch (e) { if (e.status !== 403) throw e; refused[entity] = e.message; return null; }
        }));
        return { ...Object.fromEntries(lists.filter(Boolean)), ...(Object.keys(refused).length ? { _refused: refused } : {}) };
    }

    async operate(op, args = {}, { correlationId } = {}) {
        if (!args.action && /\.read-/.test(String(op))) throw new Error(`${op}: a read is the page data, not an operation to run`);
        const { method, path, body } = this.describe(op, args);
        return this.#call(method, path, body, correlationId);
    }

    /** The request an operation is: { method, path, body }, nothing sent. */
    describe(op, args = {}) {
        const { action, from, record, id, changes } = args;
        const at = entity => `/api/${encodeURIComponent(entity)}`;
        if (action === 'create') return { method: 'POST', path: at(from), body: RuntimeSource.#own(record) };
        if (action === 'update') return { method: 'PATCH', path: `${at(from)}/${encodeURIComponent(id)}`, body: changes };
        if (action === 'remove') return { method: 'DELETE', path: `${at(from)}/${encodeURIComponent(id)}` };
        const [entity, ...rest] = String(op).split('.');
        const operation = rest.join('.');
        if (!entity || !operation) throw new Error(`${op}: not an operation of the model (<Entity>.<operation>)`);
        if (/^read-/.test(operation)) return { method: 'GET', path: operation === 'read-one' ? `${at(entity)}/{id}` : at(entity) };
        // The operation's arguments: the record's id and its inputs.
        const { action: _action, from: _from, record: _record, changes: _changes, ...inputs } = args;
        return { method: 'POST', path: `${at(entity)}/${encodeURIComponent(operation)}`, body: inputs };
    }

    // A record as the page made it, without what the page keeps for itself (its draft's id and marks).
    static #own(record = {}) {
        return Object.fromEntries(Object.entries(record).filter(([k]) => k !== 'id' && !k.startsWith('_')));
    }

    async #call(method, path, body, correlationId = newCorrelationId()) {
        const started = Date.now();
        const call = { at: new Date(started).toISOString(), method, path, ...(body !== undefined ? { body } : {}), correlationId, status: 0, ms: 0 };
        this.calls = [...this.calls, call].slice(-CALLS_KEPT);
        const r = await this.fetchImpl(`${this.origin}${path}`, {
            method, credentials: 'include',
            headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...this.headers, 'X-Correlation-Id': correlationId },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        Object.assign(call, { status: r.status, ms: Date.now() - started });
        if (r.status === 204) return {};
        const answer = await r.json().catch(() => ({}));
        // The runtime's refusal names its reason (and the rule, for a business rule): shown as the page's message.
        // the runtime's ID for it: in the refusal's body, else its header, else the one sent
        if (!r.ok) throw Object.assign(new Error(answer.message ?? answer.error ?? `${method} ${path}: ${r.status}`),
            { status: r.status, correlationId: answer.correlationId ?? r.headers?.get?.('X-Correlation-Id') ?? correlationId });
        return answer;
    }
}
