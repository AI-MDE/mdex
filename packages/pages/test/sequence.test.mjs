// A panel kept in a sequence (`sequence`: the attribute that orders its records, sequence_no): in that order, moved up
// and down by page.move, and in a tree moved under another parent by page.reparent, its children following. Each change
// is an edit in the draft, sent by save() through the entity's update.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { forest } from '../src/nesting.js';

const model = () => ({
    entities: {
        section: {
            name: 'Section', key: 'id', label: 'name',
            properties: [
                { name: 'Name', field: 'name', kind: 'attribute', role: 'display-label' },
                { name: 'Sequence', field: 'seq', kind: 'attribute', role: 'quantity' },
                { name: 'Parent', field: 'parent', kind: 'relationship', entity: 'section' },
            ],
            operations: [
                { id: 'section.list', kind: 'list', operation: 'list', roles: ['*'] },
                { id: 'section.update', kind: 'update', operation: 'update', roles: ['*'] },
            ],
        },
    },
});
const page = (type = 'Tree') => ({
    id: 'sections', title: 'Sections', data: '/api/pages/sections',
    context: { section: { entity: 'section', from: 'sections', key: 'id' } },
    panels: {
        list: { type, entity: 'section', from: 'sections', ...(type === 'Tree' ? { parent: 'parent' } : {}), sequence: 'seq',
            select: [{ field: 'name', property: 'Name' }, { field: 'seq', property: 'Sequence' }, ...(type === 'Tree' ? [{ field: 'parent', property: 'Parent' }] : [])],
            chooses: 'section', operations: ['section.list'], update: 'section.update' },
    },
});
// a root (Article 1: sections b, a, c by seq 3, 1, 2), and Article 2 with none; no seq on d
const rows = () => [
    { id: 'r1', name: 'Article 1', seq: 1, parent: null }, { id: 'r2', name: 'Article 2', seq: 2, parent: null },
    { id: 'b', name: 'Section B', seq: 3, parent: 'r1' }, { id: 'a', name: 'Section A', seq: 1, parent: 'r1' },
    { id: 'c', name: 'Section C', seq: 2, parent: 'r1' }, { id: 'a1', name: 'Sub A1', seq: 1, parent: 'a' },
];
function source(list = rows()) {
    const calls = [];
    return { calls, read: async () => ({ sections: structuredClone(list) }), operate: async (op, args) => { calls.push([op, args]); } };
}
const order = p => p.view('list').rows.map(r => r.key);
const siblings = (p, parent) => forest(p.view('list').rows, 'parent').children.get(parent).map(r => r.key);

test('@holds:sequence-order in its sequence: children within their parent; moves offered to whoever may update', async () => {
    const p = await createPage(page(), model(), source()).open('/sections');
    assert.deepEqual(siblings(p, 'r1'), ['a', 'c', 'b']);
    assert.equal(p.view('list').reorder, true);
    assert.equal(p.view('list').reparent, true);
});

test('@holds:sequence-move moved up: the two places swapped, written by Save through the update', async () => {
    const s = source(), p = await createPage(page(), model(), s).open('/sections');
    p.move('list', 'b', -1);
    assert.deepEqual(siblings(p, 'r1'), ['a', 'b', 'c']);
    p.move('list', 'a', -1);                                    // first already: nothing changes
    assert.deepEqual(siblings(p, 'r1'), ['a', 'b', 'c']);
    await p.save();
    const sent = s.calls.filter(([op]) => op === 'section.update').map(([, a]) => [a.id, a.changes.seq]).sort();
    assert.deepEqual(sent, [['b', 2], ['c', 3]]);
});

test('@holds:sequence-renumber equal or missing values: the siblings numbered 1, 2, 3 in their new order', async () => {
    const list = rows().map(r => (r.parent === 'r1' ? { ...r, seq: 5 } : r));
    const p = await createPage(page(), model(), source(list)).open('/sections');
    p.move('list', 'a', 1);                                     // b, a, c (all 5, as read) → b, c, a
    const seq = Object.fromEntries(p.view('list').rows.filter(r => r.values.parent === 'r1').map(r => [r.key, r.values.seq]));
    assert.deepEqual(seq, { b: 1, c: 2, a: 3 });
});

test('@holds:tree-reparent @never:tree-reparent moved under another parent: its children follow, it goes last there; never under its own descendant', async () => {
    const p = await createPage(page(), model(), source()).open('/sections');
    p.reparent('list', 'a', 'r2');
    assert.deepEqual(siblings(p, 'r2'), ['a']);
    assert.deepEqual(siblings(p, 'a'), ['a1'], 'its child follows it');
    assert.equal(p.view('list').rows.find(r => r.key === 'a').values.seq, 1);
    assert.throws(() => p.reparent('list', 'r2', 'a1'), /under itself or one of its own descendants/);
    p.reparent('list', 'c', null);
    assert.equal(forest(p.view('list').rows, 'parent').roots.map(r => r.key).includes('c'), true, 'to the top level');
});

test('@holds:sequence-move-in-order sorted by another column: no moves offered; a flat List moves among all its records', async () => {
    const p = await createPage(page(), model(), source()).open('/sections');
    assert.equal(p.view('list', '', { field: 'name', dir: 'asc' }).reorder, undefined);
    const flat = await createPage(page('List'), model(), source()).open('/sections');
    assert.deepEqual(order(flat).slice(0, 3), ['r1', 'a', 'a1']);
    assert.equal(flat.view('list').reparent, undefined);
});
