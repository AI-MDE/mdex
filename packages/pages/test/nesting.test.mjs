// Records nested under a parent of their own kind (projects with sub-projects): the forest the Tree panel draws, and
// what a search keeps (mde specs/design/framework/ui-tree-and-system-fields.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { forest, withAncestors } from '../src/nesting.js';

const rows = [['p1', null], ['p2', null], ['p4', 'p1'], ['p5', { id: 'p1' }], ['p6', 'p4'], ['p7', 'gone'], ['p8', 'p8']]
    .map(([key, parent]) => ({ key, values: { parent } }));

test('a forest: each record under its parent; a parent not among the rows, or itself, makes a root', () => {
    const f = forest(rows, 'parent');
    assert.deepEqual(f.roots.map(r => r.key), ['p1', 'p2', 'p7', 'p8']);
    assert.deepEqual(f.children.get('p1').map(r => r.key), ['p4', 'p5'], 'a parent given as { id } too');
    assert.deepEqual(f.children.get('p4').map(r => r.key), ['p6']);
});

test('a search keeps each match and the branch that leads to it, and stops at a loop', () => {
    assert.deepEqual([...withAncestors(rows, 'parent', [rows[4]])].sort(), ['p1', 'p4', 'p6']);
    const loop = [{ key: 'a', values: { parent: 'b' } }, { key: 'b', values: { parent: 'a' } }];
    assert.deepEqual([...withAncestors(loop, 'parent', [loop[0]])].sort(), ['a', 'b']);
});
