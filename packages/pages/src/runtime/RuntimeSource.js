// Where a page's data comes from and its operations go, on the MDE runtime (mdex packages/runtime): its one REST API,
// the same for every application, so no application writes a source of its own (sources.js wrote one per API).
//
//   read()             the page data: each list the page names (its panels' and lookups' `from`, an entity), as
//                      GET /api/<Entity>, by the entity's name: { <Entity>: [records] }
//   operate(op, args)  a change the page sends (action: create, update, remove, on one of its lists) as
//                      POST /api/<Entity>, PATCH or DELETE /api/<Entity>/<id>; any other operation (<Entity>.<operation>:
//                      a transition, a custom one) as POST /api/<Entity>/<operation> { id, ... }
//
// The runtime is the page's own origin (it serves the pages); `headers` carry who is calling when there are no logins
// (x-role), and a session cookie goes with every request.
export class RuntimeSource {
    /** A source for one page: the lists it reads are its panels' and its lookups'. */
    static forPage(page, { origin = '', headers = {}, fetchImpl } = {}) {
        const lists = new Set([...Object.values(page.panels ?? {}).map(p => p.from), ...Object.values(page.lookups ?? {}).map(l => l.from)].filter(Boolean));
        return new RuntimeSource({ lists: [...lists], origin, headers, fetchImpl });
    }

    constructor({ lists, origin = '', headers = {}, fetchImpl = (...a) => fetch(...a) }) {
        this.lists = lists;
        this.origin = origin;
        this.headers = headers;
        this.fetchImpl = fetchImpl;
        // The orchestrator calls these as functions, not methods.
        this.read = this.read.bind(this);
        this.operate = this.operate.bind(this);
    }

    async read() {
        const lists = await Promise.all(this.lists.map(async entity => [entity, await this.#call('GET', `/api/${encodeURIComponent(entity)}`)]));
        return Object.fromEntries(lists);
    }

    async operate(op, args = {}) {
        const { action, from, record, id, changes } = args;
        const at = entity => `/api/${encodeURIComponent(entity)}`;
        if (action === 'create') return this.#call('POST', at(from), RuntimeSource.#own(record));
        if (action === 'update') return this.#call('PATCH', `${at(from)}/${encodeURIComponent(id)}`, changes);
        if (action === 'remove') return this.#call('DELETE', `${at(from)}/${encodeURIComponent(id)}`);
        const [entity, ...rest] = String(op).split('.');
        const operation = rest.join('.');
        if (!entity || !operation) throw new Error(`${op}: not an operation of the model (<Entity>.<operation>)`);
        if (/^read-/.test(operation)) throw new Error(`${op}: a read is the page data, not an operation to run`);
        // The operation's arguments: the record's id and its inputs.
        const { action: _action, from: _from, record: _record, changes: _changes, ...inputs } = args;
        return this.#call('POST', `${at(entity)}/${encodeURIComponent(operation)}`, inputs);
    }

    // A record as the page made it, without what the page keeps for itself (its draft's id and marks).
    static #own(record = {}) {
        return Object.fromEntries(Object.entries(record).filter(([k]) => k !== 'id' && !k.startsWith('_')));
    }

    async #call(method, path, body) {
        const r = await this.fetchImpl(`${this.origin}${path}`, {
            method, credentials: 'include',
            headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...this.headers },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        if (r.status === 204) return {};
        const answer = await r.json().catch(() => ({}));
        // The runtime's refusal names its reason (and the rule, for a business rule): shown as the page's message.
        if (!r.ok) throw new Error(answer.message ?? answer.error ?? `${method} ${path}: ${r.status}`);
        return answer;
    }
}
