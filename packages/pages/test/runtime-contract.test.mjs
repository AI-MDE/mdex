// The pages and the runtime together: a design the runtime loads (@omnibuilder/runtime), sent as GET /model sends it (JSON),
// drawn as profile pages that check. A change to the runtime's model that the pages cannot read fails here, in the
// same repository and the same CI run (mde specs/architecture/framework-first.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadModel } from '@omnibuilder/runtime/meta';
import { RuntimeModel, ProfilePages } from '../src/runtime/index.js';
import { checkPage } from '../src/check.js';

const req = 'specs/requirements/capabilities/sales';
const id = { title: 'Id', businessType: 'uuid', column: 'id', type: 'uuid', nullable: false, key: 'primary' };
const text = (title, column) => ({ title, businessType: 'string', column, type: 'text', nullable: false });
const crud = { create: { inputs: [], outputs: 'record' }, read: { inputs: [], outputs: 'record' }, update: { inputs: [], outputs: 'record' }, delete: { inputs: [], outputs: 'none' } };
const entity = (name, table, attributes, relationships = {}) => ({
    realizes: `${req}/${table}.md`, title: name, description: `A ${name}.`, storage: { table },
    attributes: { id, ...attributes }, relationships, label: [Object.keys(attributes)[0]], states: null, operations: crud,
});
const design = {
    type: 'capability-design', capability: 'sales', realizes: `${req}/overview.md`,
    entities: {
        Customer: entity('Customer', 'customers', { name: text('Name', 'name') }),
        Order: entity('Order', 'orders', { number: text('Number', 'number') },
            { customer: { title: 'Customer', column: 'customer_id', references: 'Customer', nullable: false, onDelete: 'restrict', kind: 'association' } }),
        OrderLine: entity('OrderLine', 'order_lines', { item: text('Item', 'item') },
            { order: { title: 'Order', column: 'order_id', references: 'Order', nullable: false, onDelete: 'cascade', kind: 'composition' } }),
    },
    rules: {}, useCases: {}, pages: {},
};

function runtimeModel() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-contract-'));
    fs.mkdirSync(path.join(root, 'specs', 'design', 'capabilities', 'sales'), { recursive: true });
    fs.writeFileSync(path.join(root, 'specs', 'design', 'capabilities', 'sales', 'design.json'), JSON.stringify(design));
    const { entities } = loadModel(path.join(root, 'specs'));
    return JSON.parse(JSON.stringify(Object.fromEntries(entities)));   // as GET /model sends it
}

test('the runtime\'s model, as GET /model sends it, is drawn as profile pages that check', () => {
    const model = RuntimeModel.from(runtimeModel());
    const pages = new ProfilePages(model);
    assert.deepEqual(pages.roots(), ['Customer', 'Order'], 'a composition child has no profile of its own');
    for (const [pid, page] of Object.entries(pages.pages())) assert.deepEqual(checkPage(page, model), [], pid);
});

test('a composition the design states reaches the profile: the child edited in place, added and removed there', () => {
    const page = new ProfilePages(RuntimeModel.from(runtimeModel())).page('Order');
    const lines = Object.values(page.panels).find(p => p.entity === 'OrderLine');
    assert.ok(lines, 'the order\'s lines are on its profile');
    assert.equal(lines.add, 'OrderLine.create');
    assert.equal(lines.remove, 'OrderLine.delete');
    assert.ok(lines.select.some(s => s.edit));
});
