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
    assert.deepEqual(Object.keys(order.panels), ['order-list', 'order-detail', 'order-shipments'], 'only the children named');
    assert.deepEqual(checkPage(order, model), []);
});
