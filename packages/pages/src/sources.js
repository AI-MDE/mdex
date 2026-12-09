// Where a page's data comes from and where its operations go. A page never knows: the orchestrator calls read(url) for
// the page data and operate(op, args) for an operation. One source per application (its API's own calls and names).

/** The sample's page data, kept in memory: operations change it, a read gives it again. A change the page sends
 *  (action: create, update, remove, on one of its lists) is made on that list; other operations each their own. */
export function sampleSource(data, { delay = 0, refuse = {} } = {}) {
    const db = structuredClone(data), wait = () => new Promise(r => setTimeout(r, delay));
    let next = 100;
    const employee = id => db.employees.find(e => e.id === id) ?? fail(`no employee ${id}`);
    const one = (from, id) => (db[from] ?? fail(`no ${from}`)).find(r => String(r.id) === String(id)) ?? fail(`no ${id} in ${from}`);
    const actions = {
        create: ({ from, record }) => { const id = `${from[0]}${++next}`; (db[from] ??= []).push({ ...record, id, version: 1 }); return { id }; },
        update: ({ from, id, changes }) => { const r = one(from, id); Object.assign(r, changes, { version: (r.version ?? 0) + 1 }); },
        remove: ({ from, id }) => { one(from, id); db[from] = db[from].filter(r => String(r.id) !== String(id)); },
    };
    const ops = {
        'employee.update': ({ id, changes }) => Object.assign(employee(id), changes),
        'employee.update-status': ({ id, status }) => { employee(id).status = status; },
        'employee.transfer': () => fail('A transfer needs a department and an approval: not in this sample'),
    };
    return {
        read: async () => { await wait(); return structuredClone(db); },
        operate: async (op, args) => {
            await wait();
            if (refuse[op]) fail(refuse[op]);
            if (args?.action) return actions[args.action](args);
            if (!ops[op]) fail(`${op}: not in this sample`);
            return ops[op](args);
        },
    };
}

/** The HR demo's own API (c:\mde\hrdemo): the page data from its four lists, its operations as its routes. */
export function hrdemoSource(base, headers = {}) {
    const call = async (path, init = {}) => {
        const r = await fetch(base + path, { ...init, headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...headers } });
        const body = await r.json().catch(() => ({}));
        if (!r.ok) fail(body.error ?? `${path}: ${r.status}`);
        return body;
    };
    const list = (body, k) => body.data ?? body[k] ?? [];
    let page = null;
    const version = id => page?.employees.find(e => e.id === id)?.version;
    return {
        read: async () => {
            const [e, a] = await Promise.all([call('/employee-records/employees'), call('/project-assignment/assignments')]);
            return (page = { employees: list(e, 'employees'), assignments: list(a, 'assignments') });
        },
        operate: async (op, { action, from, id, changes, status }) => {
            if (op === 'employee.update' || (action === 'update' && from === 'employees' && op !== 'employee.manage-skills')) return call(`/employee-records/employees/${id}`, { method: 'PATCH', body: JSON.stringify({ ...changes, version: version(id) }) });
            if (op === 'employee.update-status') return call(`/employee-records/employees/${id}/status`, { method: 'POST', body: JSON.stringify({ status, version: version(id) }) });
            fail(`${op}: not mapped to the HR demo's API yet`);
        },
    };
}

function fail(message) { throw new Error(message); }
