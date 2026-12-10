// The framework on the MDE runtime (src/runtime/): the runtime's GET /model as the framework's model, a profile page
// for each root entity by convention, and the runtime's API as the pages' source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RuntimeModel } from '../src/runtime/RuntimeModel.js';
import { ProfilePages } from '../src/runtime/ProfilePages.js';
import { RuntimeSource } from '../src/runtime/RuntimeSource.js';
import { checkPage } from '../src/check.js';
import { createPage } from '../src/orchestrator.js';

// A runtime model as GET /model gives it: an Order owns its lines (composition), a Shipment refers to it
// (association), an Order belongs to a Customer. The Customer is in no authorization: open to every role.
const crud = { get: { action: 'get' }, list: { action: 'list' }, create: { action: 'create' }, update: { action: 'update' }, delete: { action: 'delete' } };
const grants = (ops, roles) => Object.fromEntries(ops.map(o => [o, Object.fromEntries(roles.map(r => [r, 'Yes']))]));
const runtime = {
    Customer: { title: 'Customer', plural: 'Customers', key: 'id', display: 'name',
        attributes: { id: { type: 'uuid', generated: true }, name: { type: 'string', label: 'Name' } }, operations: crud, relationships: { orders: { entity: 'Order', foreignKey: 'customer' } } },
    Order: { title: 'Order', plural: 'Orders', key: 'id', display: 'number', stateAttribute: 'status', states: { values: ['Open', 'Shipped'] },
        attributes: { id: { type: 'uuid', generated: true }, number: { type: 'string', label: 'Number' }, placed: { type: 'date', label: 'Placed' },
            status: { type: 'enum', label: 'Status', values: ['Open', 'Shipped'] }, customer: { type: 'reference', entity: 'Customer', label: 'Customer' },
            version: { type: 'number', generated: true, source: { type: 'feature', name: 'optimistic-concurrency' } } },
        operations: { ...crud, ship: { action: 'transition', transition: 'ship' } },
        authorization: { ...grants(['get', 'list', 'create', 'update', 'delete'], ['clerk', 'manager']), ship: { manager: 'Yes' } },
        relationships: { orderLines: { entity: 'OrderLine', foreignKey: 'order', kind: 'composition' }, shipments: { entity: 'Shipment', foreignKey: 'order', kind: 'association' } } },
    OrderLine: { title: 'Order line', key: 'id', display: 'item',
        attributes: { id: { type: 'uuid', generated: true }, item: { type: 'string', label: 'Item' }, quantity: { type: 'number', label: 'Quantity' }, order: { type: 'reference', entity: 'Order', kind: 'composition' } },
        operations: crud, authorization: grants(['get', 'list', 'create', 'update', 'delete'], ['clerk']), relationships: {} },
    Shipment: { title: 'Shipment', key: 'id', display: 'carrier',
        attributes: { id: { type: 'uuid', generated: true }, carrier: { type: 'string', label: 'Carrier' }, order: { type: 'reference', entity: 'Order', kind: 'association' } },
        operations: crud, authorization: grants(['get', 'list', 'create'], ['manager']), relationships: {} },
};
const model = RuntimeModel.from(runtime);

test('the runtime model: properties with their control, the key and Feature fields read-only, the roles of each operation', () => {
    const order = model.entities.Order;
    const prop = f => order.properties.find(p => p.field === f);
    assert.equal(order.label, 'number');
    assert.equal(prop('number').role, 'display-label');
    assert.equal(prop('placed').role, 'schedule');
    assert.deepEqual(prop('status').values, ['Open', 'Shipped']);
    assert.deepEqual({ kind: prop('customer').kind, entity: prop('customer').entity }, { kind: 'relationship', entity: 'Customer' });
    assert.ok(prop('id').readOnly && prop('version').readOnly, 'the key and a Feature\'s field are the runtime\'s');
    assert.ok(prop('id').system && prop('version').system, 'a generated key and a Feature\'s field are system fields: never a person\'s, on a new record too');
    assert.ok(!prop('number').system && !prop('placed').system, 'a person\'s fields are not');
    const supplied = RuntimeModel.from({ Code: { key: 'code', display: 'code', attributes: { code: { type: 'string' } }, operations: crud, relationships: {} } });
    assert.ok(supplied.entities.Code.properties[0].readOnly && !supplied.entities.Code.properties[0].system, 'a key a person gives is read-only once saved, but theirs to give on a new record');
    assert.deepEqual(order.operations.find(o => o.operation === 'ship').roles, ['manager']);
    assert.equal(order.operations.find(o => o.operation === 'list').id, 'Order.read-list', 'a read is named as one');
    assert.deepEqual(model.entities.Customer.operations[0].roles, ['*'], 'an entity the authorization does not name is open to every role');
    assert.deepEqual(order.relationships.map(r => `${r.name}:${r.kind}`), ['orderLines:composition', 'shipments:association']);
});

test('a profile for each root; a composition child has none of its own', () => {
    const pages = new ProfilePages(model);
    assert.deepEqual(pages.roots(), ['Customer', 'Order', 'Shipment']);
    for (const [id, page] of Object.entries(pages.pages())) assert.deepEqual(checkPage(page, model), [], `${id} is a valid page`);
});

test('the profile: the list chooses, the details edit what a person may, a composition child is edited in place, an association listed', () => {
    const page = new ProfilePages(model).page('Order');
    const lines = page.panels['order-order-lines'], shipments = page.panels['order-shipments'], detail = page.panels['order-detail'];
    assert.equal(page.panels['order-list'].chooses, 'order');
    assert.deepEqual(detail.where, { id: '{order}' });
    assert.ok(detail.select.find(s => s.field === 'number').edit);
    assert.ok(!detail.select.some(s => s.field === 'version' && s.edit), 'a Feature\'s field is not edited');
    assert.ok(detail.operations.includes('Order.ship'), 'the transition is the record\'s action');
    assert.deepEqual(lines.where, { order: '{order}' });
    assert.equal(lines.add, 'OrderLine.create');
    assert.equal(lines.remove, 'OrderLine.delete');
    assert.ok(lines.select.every(s => s.field !== 'order'), 'the parent is not repeated in its child');
    assert.equal(shipments.remove, undefined, 'an association\'s records are not removed from here');
    assert.equal(page.lookups.Customer.label, 'name');
    assert.equal(page.layout.group.cells[1].group.cells[1].group.presentation, 'tabs', 'two children: tabs');
});

test('the orchestrator draws a profile from the runtime: a reference shown by its label, its value the id', async () => {
    const page = new ProfilePages(model).page('Order');
    const data = { Order: [{ id: 'o1', number: 'A-1', customer: 'c1', status: 'Open' }], Customer: [{ id: 'c1', name: 'Acme' }], OrderLine: [{ id: 'l1', item: 'Pen', quantity: 2, order: 'o1' }], Shipment: [] };
    const p = createPage(page, model, { read: async () => data, operate: async () => ({}), roles: ['clerk'] });
    await p.open('');
    const customer = p.view('order-detail').fields.find(f => f.field === 'customer');
    assert.deepEqual(customer.options, [{ value: 'c1', label: 'Acme' }]);
    assert.equal(p.view('order-order-lines').rows.length, 1);
    assert.deepEqual(p.view('order-detail').actions, [], 'shipping is the manager\'s, not the clerk\'s');
});

test('the runtime source: the lists the page names, and each change as the runtime\'s route', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push(`${init.method} ${url}${init.body ? ' ' + init.body : ''}`); return { ok: true, status: init.method === 'DELETE' ? 204 : 200, json: async () => (init.method === 'GET' ? [] : { id: 'n1' }) }; };
    const source = RuntimeSource.forPage(new ProfilePages(model).page('Order'), { fetchImpl });
    const data = await source.read();
    assert.deepEqual(Object.keys(data).sort(), ['Customer', 'Order', 'OrderLine', 'Shipment']);
    calls.length = 0;
    await source.operate('OrderLine.create', { action: 'create', from: 'OrderLine', record: { id: 'new-1', _new: true, item: 'Ink', order: 'o1' } });
    await source.operate('Order.update', { action: 'update', from: 'Order', id: 'o1', changes: { number: 'A-2' } });
    await source.operate('OrderLine.delete', { action: 'remove', from: 'OrderLine', id: 'l1' });
    await source.operate('Order.ship', { id: 'o1' });
    assert.deepEqual(calls, [
        'POST /api/OrderLine {"item":"Ink","order":"o1"}', 'PATCH /api/Order/o1 {"number":"A-2"}', 'DELETE /api/OrderLine/l1', 'POST /api/Order/ship {"id":"o1"}',
    ]);
});

test('a refusal from the runtime is the page\'s message', async () => {
    const fetchImpl = async () => ({ ok: false, status: 422, json: async () => ({ code: 'business-rule', message: 'Allocation would total 120%.' }) });
    await assert.rejects(new RuntimeSource({ lists: [], fetchImpl }).operate('Order.ship', { id: 'o1' }), /Allocation would total 120%/);
});

// Dashboards, overrides and measures (mde specs/design/framework/pages-by-convention.md).
import { DashboardPages } from '../src/runtime/DashboardPages.js';
import { Measures } from '../src/measures.js';

test('a dashboard for each designed dashboard: a Measures panel per entity, for its roles, that checks', () => {
    const design = { 'sales-dashboard': { kind: 'dashboard', title: 'Sales', roles: ['manager'], measures: [
        { title: 'Open orders', entity: 'Order', aggregate: 'count', where: { status: 'Open' } },
        { title: 'Orders by customer', entity: 'Order', aggregate: 'count', by: 'customer' },
    ] }, 'order-list': { kind: 'list', title: 'Orders' } };
    const pages = new DashboardPages(model, design).pages();
    assert.deepEqual(Object.keys(pages), ['sales-dashboard'], 'only dashboards with measures');
    const page = pages['sales-dashboard'];
    assert.deepEqual(page.roles, ['manager']);
    assert.equal(page.lookups.Customer.label, 'name', 'a group by a reference is named by its label');
    assert.deepEqual(checkPage(page, model), []);
});

test('measures: count, sum, avg over the records that meet the condition, and by a field, the largest first', () => {
    const rows = [{ status: 'Open', total: 10, customer: 'c1' }, { status: 'Open', total: 30, customer: 'c2' }, { status: 'Shipped', total: 5, customer: 'c1' }, { status: 'Open', total: 20, customer: 'c1' }];
    const [open, sum, avg, by] = Measures.of(rows, [
        { title: 'Open', aggregate: 'count', where: { status: 'Open' } },
        { title: 'Total', aggregate: 'sum', attribute: 'total' },
        { title: 'Average open', aggregate: 'avg', attribute: 'total', where: { status: { condition: 'equals', value: 'Open' } } },
        { title: 'By customer', aggregate: 'count', by: 'customer' },
    ], (_, key) => key.toUpperCase());
    assert.equal(open.value, 3);
    assert.equal(sum.value, 65);
    assert.equal(avg.value, 20);
    assert.deepEqual(by.groups, [{ key: 'c1', label: 'C1', value: 3 }, { key: 'c2', label: 'C2', value: 1 }]);
});

test('the orchestrator gives a Measures panel its measures, a group by a reference named by its record', async () => {
    const page = new DashboardPages(model, { d: { kind: 'dashboard', title: 'D', measures: [{ title: 'By customer', entity: 'Order', aggregate: 'count', by: 'customer' }] } }).pages().d;
    const data = { Order: [{ id: 'o1', customer: 'c1' }, { id: 'o2', customer: 'c1' }], Customer: [{ id: 'c1', name: 'Acme' }] };
    const p = createPage(page, model, { read: async () => data, operate: async () => ({}), roles: [] });
    await p.open('');
    const [m] = p.view(Object.keys(page.panels)[0]).measures;
    assert.deepEqual(m.groups, [{ key: 'c1', label: 'Acme', value: 2 }]);
});

test('overrides (ui.json profiles): an entity left out, the list\'s columns, hidden fields, the children and their order', () => {
    const pages = new ProfilePages(model, { Customer: { omit: true }, Order: { columns: ['number', 'status'], hidden: ['placed'], children: ['shipments'], tabs: false } });
    assert.deepEqual(pages.roots(), ['Order', 'Shipment']);
    const order = pages.page('Order');
    assert.deepEqual(order.panels['order-list'].select.map(s => s.field), ['number', 'status']);
    assert.ok(!order.panels['order-detail'].select.some(s => s.field === 'placed'));
    assert.deepEqual(Object.keys(order.panels), ['order-list', 'order-filter', 'order-detail', 'order-shipments'], 'only the children named; a filter by its status');
    assert.deepEqual(checkPage(order, model), []);
});

// A page's Under the hood (PageHood.jsx): what Save will send, described without sending it; the requests made; the draft.
test('the runtime source describes a request without sending it, and keeps the requests it made', async () => {
    const sent = [];
    const fetchImpl = async (url, init) => { sent.push(url); return { ok: init.method !== 'PATCH', status: init.method === 'PATCH' ? 409 : 200, json: async () => (init.method === 'GET' ? [] : { message: 'changed by someone else' }) }; };
    const source = RuntimeSource.forPage(new ProfilePages(model).page('Order'), { fetchImpl });
    assert.deepEqual(source.describe('OrderLine.create', { action: 'create', from: 'OrderLine', record: { id: 'new-1', _new: true, item: 'Ink' } }), { method: 'POST', path: '/api/OrderLine', body: { item: 'Ink' } });
    assert.deepEqual(source.describe('Order.update', { action: 'update', from: 'Order', id: 'o1', changes: { number: 'A-2' } }), { method: 'PATCH', path: '/api/Order/o1', body: { number: 'A-2' } });
    assert.deepEqual(source.describe('Order.delete', { action: 'remove', from: 'Order', id: 'o1' }), { method: 'DELETE', path: '/api/Order/o1' });
    assert.deepEqual(source.describe('Order.ship', { id: 'o1' }), { method: 'POST', path: '/api/Order/ship', body: { id: 'o1' } });
    assert.deepEqual(source.describe('Order.read-list'), { method: 'GET', path: '/api/Order' });
    assert.equal(sent.length, 0, 'describing sends nothing');
    await assert.rejects(source.operate('Order.read-list', {}), /a read is the page data/);
    await source.read();
    await assert.rejects(source.operate('Order.update', { action: 'update', from: 'Order', id: 'o1', changes: { number: 'A-2' } }), /changed by someone else/);
    assert.deepEqual(source.calls.map(c => `${c.method} ${c.path} ${c.status}`).sort(), [
        'GET /api/Customer 200', 'GET /api/Order 200', 'GET /api/OrderLine 200', 'GET /api/Shipment 200', 'PATCH /api/Order/o1 409',
    ]);
    assert.deepEqual(source.calls.at(-1).body, { number: 'A-2' });
});

test('the orchestrator gives its draft as kept, a copy: created, changes, removed', async () => {
    const page = new ProfilePages(model).page('Order');
    const data = { Order: [{ id: 'o1', number: 'A-1', customer: 'c1', status: 'Open' }], Customer: [{ id: 'c1', name: 'Acme' }], OrderLine: [{ id: 'l1', item: 'Pen', quantity: 2, order: 'o1' }], Shipment: [] };
    const p = createPage(page, model, { read: async () => data, operate: async () => ({}), roles: ['clerk'] });
    await p.open('?order=o1');
    p.edit('order-detail', 'o1', 'number', 'A-2');
    p.add('order-order-lines', { item: 'Ink' });
    p.remove('order-order-lines', 'l1');
    const d = p.drafted();
    assert.deepEqual(d.changes, [{ from: 'Order', id: 'o1', op: 'Order.update', fields: { number: 'A-2' } }]);
    assert.equal(d.created.length, 1);
    assert.deepEqual(d.created[0].links, [{ field: 'order', context: 'order', key: 'o1', of: 'id' }]);
    assert.deepEqual(d.removed, [{ from: 'OrderLine', id: 'l1', op: 'OrderLine.delete' }]);
    d.changes.length = 0;
    assert.equal(p.drafted().changes.length, 1, 'a copy: the page\'s draft is untouched');
});

// A list the person's roles may not read: its panels are hidden, the rest of the page drawn (an HR administrator on an
// Employee's profile, whose performance reviews are the people manager's alone).
test('a list refused for the roles (403) is left out and its panels show nothing; any other failure fails the read', async () => {
    const page = new ProfilePages(model).page('Order');
    const rows = { Order: [{ id: 'o1', number: 'A-1', customer: 'c1' }], Customer: [{ id: 'c1', name: 'Acme' }], OrderLine: [] };
    const answer = status => async url => {
        const entity = url.split('/').pop();
        if (entity === 'Shipment') return { ok: false, status, json: async () => ({ code: 'forbidden', message: 'clerk is not allowed to run Shipment.list.' }) };
        return { ok: true, status: 200, json: async () => rows[entity] };
    };
    const source = RuntimeSource.forPage(page, { fetchImpl: answer(403) });
    const data = await source.read();
    assert.deepEqual(data._refused, { Shipment: 'clerk is not allowed to run Shipment.list.' });
    assert.equal(data.Shipment, undefined);
    const p = createPage(page, model, { read: source.read, operate: source.operate, roles: ['clerk'] });
    await p.open('?order=o1');
    assert.equal(p.nothing('order-shipments'), true, 'the refused list\'s panel is hidden');
    assert.equal(p.nothing('order-detail'), false, 'the rest is drawn');
    assert.equal(p.view('order-list').rows.length, 1);
    await assert.rejects(RuntimeSource.forPage(page, { fetchImpl: answer(500) }).read(), /not allowed/);
});

// The designer's check against the page data: a record leaves out an optional field it has no value for (the runtime
// sends no null), so a field the model defines is never "missing" from the data (Work items with no process, input…).
test('the check against the page data: a field the model defines may be absent from every record', () => {
    const page = new ProfilePages(model).page('Order');
    const data = { Order: [{ id: 'o1', number: 'A-1', status: 'Open' }], Customer: [], OrderLine: [], Shipment: [] };   // no placed, no customer
    assert.deepEqual(checkPage(page, model, data), []);
    page.panels['order-list'].select.push({ field: 'notInTheModel', property: 'number', title: 'X' });
    assert.deepEqual(checkPage(page, model, data), ["order-list: the page data's Order has no notInTheModel"], 'a field only the data could have is still looked for');
});

// Filters (mde specs/design/framework/pages-by-convention.md#search-and-filters).
test('a profile gets a Filter panel over its list for its choice columns; ui.json names others, or none', () => {
    const order = new ProfilePages(model).page('Order');
    assert.deepEqual(order.panels['order-filter'].filters.map(f => f.field), ['status', 'customer'], 'its status and its reference, among its columns');
    assert.deepEqual(order.panels['order-filter'].applies, ['order-list']);
    assert.deepEqual(order.layout.group.cells[0].group.cells.map(c => c.panel), ['order-filter', 'order-list'], 'above its list');
    assert.equal(new ProfilePages(model).page('Customer').panels['customer-filter'], undefined, 'nothing to filter by: the search box only');
    assert.equal(new ProfilePages(model, { Order: { filters: [] } }).page('Order').panels['order-filter'], undefined, 'ui.json: none');
    assert.deepEqual(new ProfilePages(model, { Order: { filters: ['placed'] } }).page('Order').panels['order-filter'].filters.map(f => f.field), ['placed']);
    assert.deepEqual(checkPage(order, model), []);
});

test('filters narrow the panels they apply to, each by its op; empty is no condition; their values are in the address', async () => {
    const page = new ProfilePages(model, { Order: { filters: ['status', 'customer', 'placed', 'number'] } }).page('Order');
    const f = page.panels['order-filter'].filters;
    f[2].op = 'from'; f[3].op = 'contains';
    const data = { Order: [{ id: 'o1', number: 'A-1', status: 'Open', placed: '2026-01-05', customer: 'c1' }, { id: 'o2', number: 'B-7', status: 'Shipped', placed: '2026-03-01', customer: 'c2' }, { id: 'o3', number: 'A-9', status: 'Open', placed: '2026-04-01', customer: 'c2' }],
        Customer: [{ id: 'c1', name: 'Acme' }, { id: 'c2', name: 'Bolt' }], OrderLine: [], Shipment: [] };
    const p = createPage(page, model, { read: async () => data, operate: async () => ({}) });
    await p.open('?status=Open');
    const ids = () => p.view('order-list').rows.map(r => r.key);
    assert.deepEqual(ids(), ['o1', 'o3'], 'from the address');
    assert.equal(p.address().includes('status=Open'), true);
    p.filter('placed', '2026-02-01');
    assert.deepEqual(ids(), ['o3'], 'and placed from');
    p.filter('status', '');
    assert.deepEqual(ids(), ['o2', 'o3'], 'emptied: no condition');
    p.filter('number', 'a-');
    assert.deepEqual(ids(), ['o3'], 'contains, any case');
    const v = p.view('order-filter');
    assert.equal(v.active, 2);
    assert.deepEqual(v.filters.find(x => x.name === 'customer').options, [{ value: 'c1', label: 'Acme' }, { value: 'c2', label: 'Bolt' }], 'a reference: its records by label');
    p.clearFilters('order-filter');
    assert.deepEqual(ids(), ['o1', 'o2', 'o3']);
    assert.equal(p.nothing('order-filter'), false);
    assert.equal(p.view('order-detail').record.number, 'A-1', 'the details are not filtered');
});

test('a Filter panel is checked: its fields, ops, names, and the panels it applies to', () => {
    const page = new ProfilePages(model).page('Order');
    page.panels['order-filter'] = { ...page.panels['order-filter'], applies: ['nope'], filters: [{ field: 'shoe', op: 'near' }, { field: 'status' }, { field: 'status' }, { field: 'number', name: 'order' }] };
    assert.deepEqual(checkPage(page, model).filter(x => x.startsWith('order-filter')), [
        'order-filter: Order has no shoe', 'order-filter: shoe: no filter op near (one of equals, contains, from, to, in)', 'order-filter: two filters named status',
        "order-filter: order is the page's context (a choice), not a filter's name", 'order-filter: applies to nope, not a panel of the page',
    ]);
});

// pages-extensions.md: the registry of panel types, the extended Filter panel, the model's transitions
import { Extensions } from '../src/extensions.js';
import { FilterCriteria } from '../src/orchestrator.js';

test('panel types are registered: the built-ins first, an application\'s checked by the page check, a second registration refused', () => {
    const reg = new Extensions();
    assert.deepEqual(reg.panelTypes(), ['List', 'Detail', 'Measures', 'Filter', 'Chart']);
    reg.add({ panels: [{ type: 'Board', title: 'Board', Component: () => null, check: s => (s.lane ? [] : ['a Board with no lane field']) }] });
    assert.deepEqual(reg.panelTypes().slice(-1), ['Board']);
    assert.equal(reg.drawsRows('Board'), true, 'it draws records by default');
    assert.equal(reg.drawsRows('Filter'), false);
    assert.throws(() => reg.add({ panels: [{ type: 'Board', Component: () => null }] }), /registered already/);
    reg.add({ panels: [{ type: 'Board', Component: () => null, replaces: true }] });

    Extensions.shared.add({ panels: [{ type: 'TestBoard', Component: () => null, check: s => (s.lane ? [] : ['a Board with no lane field']), replaces: true }] });
    const page = new ProfilePages(model).page('Order');
    page.panels['order-list'] = { ...page.panels['order-list'], type: 'TestBoard' };
    page.panels['order-detail'] = { ...page.panels['order-detail'], type: 'Nope' };
    const problems = checkPage(page, model);
    assert.ok(problems.includes('order-list: a Board with no lane field'), 'its own check');
    assert.ok(problems.includes('order-detail: no panel type Nope'));
});

test('a Filter panel\'s quick search, chips and More criteria narrow the panels, registered types too, and are in the address', async () => {
    Extensions.shared.add({ panels: [{ type: 'TestCards', Component: () => null, replaces: true }] });
    const page = new ProfilePages(model).page('Order');
    page.panels['order-cards'] = { ...page.panels['order-list'], type: 'TestCards', chooses: undefined };
    page.panels['order-filter'] = { type: 'Filter', entity: 'Order', title: 'Filter', search: ['number'], filters: [{ field: 'status', property: 'status', chips: true }], more: true };
    const data = { Order: [{ id: 'o1', number: 'A-1', status: 'Open', placed: '2026-01-05' }, { id: 'o2', number: 'B-7', status: 'Shipped', placed: '2026-03-01' }, { id: 'o3', number: 'A-9', status: 'Open', placed: '2026-04-01' }],
        Customer: [], OrderLine: [], Shipment: [] };
    const p = createPage(page, model, { read: async () => data, operate: async () => ({}) });
    await p.open('?q=a');
    const ids = name => p.view(name).rows.map(r => r.key);
    assert.deepEqual(ids('order-list'), ['o1', 'o3'], 'searched from the address');
    assert.deepEqual(ids('order-cards'), ['o1', 'o3'], 'a registered type that draws records is narrowed too');
    p.filter('q', '');
    p.filter('status', 'Open,Shipped');
    assert.deepEqual(ids('order-list'), ['o1', 'o2', 'o3'], 'chips: any of those ticked');
    p.filter('status', 'Shipped');
    assert.deepEqual(ids('order-list'), ['o2']);
    p.filter('status', '');
    p.filter('more', FilterCriteria.format([{ field: 'placed', op: 'from', value: '2026-02-01' }, { field: 'number', op: 'contains', value: 'a' }]));
    assert.deepEqual(ids('order-list'), ['o3'], 'every More criterion');
    const v = p.view('order-filter');
    assert.equal(v.active, 2);
    assert.equal(v.filters[0].op, 'in', 'chips are "one of"');
    assert.ok(v.more.fields.some(f => f.field === 'placed'), 'More offers the entity\'s fields');
    const again = createPage(page, model, { read: async () => data, operate: async () => ({}) });
    await again.open(p.address());
    assert.deepEqual(again.view('order-list').rows.map(r => r.key), ['o3'], 'the same from the address');
    p.clearFilters('order-filter');
    assert.deepEqual(ids('order-list'), ['o1', 'o2', 'o3'], 'Clear empties the search and More too');
    assert.equal(p.view('order-detail').record != null, true, 'a Detail is not filtered');
    assert.deepEqual(FilterCriteria.parse('a~from~x%3By;b~nope~1;c~equals~'), [{ field: 'a', op: 'from', value: 'x;y' }, { field: 'b', op: 'equals', value: '1' }]);
});

test('the model gives each entity\'s transitions, by the framework\'s operation ids', () => {
    const m = RuntimeModel.from({ Task: { key: 'id', stateAttribute: 'status', states: { values: ['open', 'done'] },
        attributes: { id: { type: 'uuid' }, status: { type: 'enum', values: ['open', 'done'] } },
        operations: { list: { action: 'list' }, complete: { action: 'transition', transition: 'complete' } },
        transitions: { complete: { from: ['open'], to: 'done', operation: 'complete' } } } });
    assert.equal(m.entities.Task.stateField, 'status');
    assert.deepEqual(m.entities.Task.transitions, [{ from: ['open'], to: 'done', operation: 'Task.complete' }]);
});

test('a registered type\'s declared options are checked: required, among the panel\'s fields, of a kind it accepts', () => {
    Extensions.shared.add({ panels: [{ type: 'TestTimeline', Component: () => null, replaces: true,
        options: [{ name: 'start', title: 'Starts', kind: 'field', accepts: ['date'], required: true }, { name: 'group', kind: 'field' }] }] });
    const page = new ProfilePages(model).page('Order');
    // the list without placed (the profile's list has every column now), so that choosing it is checked
    page.panels['order-list'].select = page.panels['order-list'].select.filter(s => s.field !== 'placed');
    const problems = spec => { page.panels['order-list'] = { ...page.panels['order-list'], type: 'TestTimeline', ...spec }; return checkPage(page, model).filter(x => x.startsWith('order-list')); };
    assert.deepEqual(problems({}), ['order-list: its Starts is not set']);
    assert.deepEqual(problems({ start: 'placed' }), ['order-list: its Starts placed is not among its fields']);
    const select = [...page.panels['order-list'].select, { field: 'placed', property: 'placed' }];
    assert.deepEqual(problems({ start: 'placed', select }), []);
    assert.deepEqual(problems({ start: 'number', select }), ['order-list: its Starts number is not date']);
    assert.deepEqual(problems({ start: 'placed', select, group: 'nope' }), ['order-list: its group: Order has no nope']);
});

test('a Chart: its records by a field, how many or a total; colours by the field\'s order; past 8 groups, Other; filters narrow it', async () => {
    const page = new ProfilePages(model).page('Order');
    page.panels['order-chart'] = { type: 'Chart', entity: 'Order', from: 'Order', title: 'By status', by: 'status' };
    page.panels['order-filter'] = { type: 'Filter', entity: 'Order', title: 'Filter', search: ['number'] };
    const data = { Order: [{ id: 'o1', number: 'A-1', status: 'Shipped' }, { id: 'o2', number: 'B-7', status: 'Open' }, { id: 'o3', number: 'A-9', status: 'Shipped' }], Customer: [], OrderLine: [], Shipment: [] };
    const p = createPage(page, model, { read: async () => data, operate: async () => ({}) });
    await p.open('');
    const v = p.view('order-chart');
    assert.deepEqual(v.groups.map(g => [g.label, g.value, g.slot]), [['Shipped', 2, 1], ['Open', 1, 0]], 'largest first; Open keeps the first colour (its place among the values)');
    assert.equal(v.total, 3);
    assert.equal(v.display, 'bar', 'bars unless the page says pie');
    assert.equal(p.nothing('order-chart'), false);
    p.filter('q', 'b');
    assert.deepEqual(p.view('order-chart').groups.map(g => [g.label, g.value, g.slot]), [['Open', 1, 0]], 'the filter narrows it; Open keeps its colour');
    assert.deepEqual(checkPage({ ...page, panels: { ...page.panels, 'order-chart': { ...page.panels['order-chart'], by: undefined } } }, model).filter(x => x.startsWith('order-chart')), ['order-chart: its By is not set']);

    const many = { ...data, Order: Array.from({ length: 12 }, (_, i) => ({ id: `o${i}`, number: `N-${i}`, status: 'Open', placed: `2026-01-${String(i + 1).padStart(2, '0')}` })) };
    page.panels['order-chart'] = { ...page.panels['order-chart'], by: 'number' };
    const q = createPage(page, model, { read: async () => many, operate: async () => ({}) });
    await q.open('');
    const g = q.view('order-chart').groups;
    assert.equal(g.length, 8);
    assert.deepEqual([g[7].label, g[7].value, g[7].slot], ['Other (5)', 5, null], 'the rest as one, with no colour of its own');
});

test('the Help add-on: the model\'s descriptions reach the fields, columns and filters; a page can turn it off', async () => {
    const m = RuntimeModel.from({ Task: { key: 'id', description: 'Work to do.', attributes: { id: { type: 'uuid' }, title: { type: 'string', description: 'What it is called.' }, due: { type: 'date' } }, operations: { list: { action: 'list' } } } });
    assert.equal(m.entities.Task.description, 'Work to do.');
    assert.equal(m.entities.Task.properties.find(p => p.name === 'title').description, 'What it is called.');
    const page = { title: 'Tasks', context: {}, panels: {
        list: { type: 'List', entity: 'Task', from: 'Task', select: [{ field: 'title', property: 'title' }, { field: 'due', property: 'due' }] },
        filter: { type: 'Filter', entity: 'Task', filters: [{ field: 'title', property: 'title', op: 'contains' }], more: true } } };
    const data = { Task: [{ id: 't1', title: 'A', due: '2026-12-10' }] };
    const p = createPage(page, m, { read: async () => data, operate: async () => ({}) });
    await p.open('');
    assert.deepEqual(p.view('list').fields.map(f => f.help), ['What it is called.', undefined], 'none where the model says nothing');
    assert.equal(p.view('filter').filters[0].help, 'What it is called.');
    assert.equal(p.view('filter').more.fields.find(f => f.field === 'title').help, 'What it is called.');
    const off = createPage({ ...page, addons: { help: false } }, m, { read: async () => data, operate: async () => ({}) });
    await off.open('');
    assert.equal(off.view('list').fields[0].help, undefined, 'turned off by the page');
});

test('a page\'s icon is ui.json\'s, a profile\'s or a dashboard\'s; with none, the page has none (the menu shows its initial)', () => {
    assert.equal(new ProfilePages(model, { Order: { icon: '▦' } }).page('Order').icon, '▦');
    assert.equal('icon' in new ProfilePages(model).page('Order'), false, 'never chosen from the name');
    const sales = { kind: 'dashboard', title: 'Sales', icon: '📈', measures: [{ title: 'Open', entity: 'Order', aggregate: 'count' }] };
    const pages = new DashboardPages(model, { sales, plain: { ...sales, icon: undefined } }).pages();
    assert.equal(pages.sales.icon, '📈');
    assert.equal('icon' in pages.plain, false);
});

test('nested records (a reference to its own kind): the profile page lists them as a tree, unless ui.json says list', () => {
    const nested = { Project: { title: 'Project', plural: 'Projects', key: 'id', display: 'name',
        attributes: { id: { type: 'uuid', generated: true }, name: { type: 'string' }, parent: { type: 'reference', entity: 'Project' } },
        operations: crud, relationships: { projects: { entity: 'Project', foreignKey: 'parent' } } } };
    const m = RuntimeModel.from(nested);
    assert.equal(m.entities.Project.parent, 'parent');
    const listOf = overrides => Object.values(new ProfilePages(m, overrides).pages()).flatMap(p => Object.values(p.panels)).find(x => x.from === 'Project' && !x.where && x.type !== 'Detail' && x.type !== 'Filter');
    const tree = listOf({});
    assert.equal(tree.type, 'Tree');
    assert.equal(tree.parent, 'parent');
    assert.ok(tree.select.some(s => s.field === 'parent'), 'the parent is among its fields');
    assert.equal(listOf({ Project: { view: 'list' } }).type, 'List');
});

