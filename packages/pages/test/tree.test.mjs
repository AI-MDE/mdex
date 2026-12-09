// The layout tree (docs/layout.md): its rules and every change, each on the Employee Directory's layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/tree.js';
import { page } from './helpers.mjs';

const layout = () => page().layout;
const PANELS = ['employee-list', 'employee-detail', 'skills', 'assignment-summary', 'timeline'];
const shape = c => c.group ? { [c.group.presentation ?? c.group.orientation]: c.group.cells.map(shape), sizes: c.group.sizes } : c.panel || '·';

test('§2 the rules: the sample is right; ids, a panel or a group, two cells at least, a size each, "auto" only down, a panel once', () => {
    assert.deepEqual(T.check(layout(), PANELS), []);
    const bad = { id: 'root', group: { orientation: 'horizontal', sizes: ['auto', 0, 5], cells: [
        { id: 'a', panel: 'skills' }, { id: 'a', panel: 'skills', group: { orientation: 'diagonal', sizes: [], cells: [{ id: 'x' }] } }, { panel: 'nope' }] } };
    assert.deepEqual(T.check(bad, PANELS), [
        'root: "auto" is a height, for a vertical group',
        'root: a size is a positive number or "auto"',
        'Two cells are a',
        'a holds a panel and a group',
        'a: its group is neither horizontal nor vertical',
        'a: its group has fewer than two cells',
        'a: its group needs one size per cell',
        'A cell has no id',
        '(no id): no panel nope',
    ]);
    assert.deepEqual(T.check({ id: 't', group: { orientation: 'horizontal', presentation: 'tabs', cells: [{ id: 'a', panel: 'skills' }, { id: 'b', panel: '' }] } }), [], 'tabs need no sizes; an empty container is kept');
});

test('§3 split: in N, its panel first (or last), the new cells empty, equal sizes; a split cell split as a whole', () => {
    const was = layout();
    const t = T.split(was, 'skills', 'horizontal', 3);
    assert.deepEqual(shape(T.find(t, 'skills').cell), { horizontal: ['skills', '·', '·'], sizes: [33.33, 33.33, 33.33] });
    assert.deepEqual(T.check(t, PANELS), []);
    assert.equal(T.find(was, 'skills').cell.panel, 'skills', 'the tree given is left as it was');
    const b = T.split(was, 'skills', 'vertical', 2, true);
    assert.deepEqual(shape(T.find(b, 'skills').cell), { vertical: ['·', 'skills'], sizes: [50, 50] });
    const whole = T.split(was, 'right', 'horizontal');
    assert.deepEqual(shape(T.find(whole, 'right').cell).horizontal[1], '·');
    assert.deepEqual(T.find(whole, 'right').cell.group.cells[0].group.cells.map(c => c.panel), ['employee-detail', 'skills', 'assignment-summary']);
});

test('§3 add a sibling: an empty cell in the group, the numbers equal again, "auto" kept', () => {
    const t = T.addSibling(layout(), 'employee-list');
    assert.deepEqual(shape(t), { horizontal: ['employee-list', '·', shape(T.find(layout(), 'right').cell)], sizes: [33.33, 33.33, 33.33] });
    const d = T.addSibling(layout(), 'skills', true);
    assert.deepEqual(T.find(d, 'right').cell.group.sizes, ['auto', 'auto', 'auto', 'auto']);
    assert.throws(() => T.addSibling(layout(), 'root'), /split it/);
});

test('§3 remove: the rest share the room; a group left with one cell collapses into it', () => {
    const t = T.remove(layout(), 'skills');
    assert.deepEqual(T.find(t, 'right').cell.group.cells.map(c => c.panel), ['employee-detail', 'assignment-summary']);
    const one = T.remove(T.remove(t, 'assignment-summary'), 'employee-list');
    assert.deepEqual(one, { id: 'root', panel: 'employee-detail' }, 'both groups collapsed: the detail is the page');
    assert.throws(() => T.remove(layout(), 'root'));
});

test('§3 unsplit: the group goes, an empty container left', () => {
    const t = T.unsplit(layout(), 'right');
    assert.deepEqual(T.find(t, 'right').cell, { id: 'right', panel: '' });
    assert.throws(() => T.unsplit(layout(), 'skills'), /not split/);
});

test('§3 resize: only the two cells by the boundary change, each kept to a minimum', () => {
    const t = T.resize(layout(), 'root', 0, 10);
    assert.deepEqual(T.find(t, 'root').cell.group.sizes, [51.67, 48.33]);
    assert.deepEqual(T.find(T.resize(layout(), 'root', 0, -100), 'root').cell.group.sizes, [8, 92]);
    const three = T.split(layout(), 'employee-list', 'horizontal', 3);
    assert.deepEqual(T.find(T.resize(three, 'employee-list', 1, 5), 'employee-list').cell.group.sizes, [33.33, 38.33, 28.33]);
    assert.throws(() => T.resize(layout(), 'right', 0, 5), /no boundary/, '"auto" heights have no boundary to drag');
});

test('§3 swap: two panels change places, each with its controls', () => {
    const l = layout();
    T.find(l, 'skills').cell.controls = { maximize: false };
    const t = T.swap(l, 'employee-list', 'skills');
    assert.equal(T.find(t, 'employee-list').cell.panel, 'skills');
    assert.deepEqual(T.find(t, 'employee-list').cell.controls, { maximize: false });
    assert.equal(T.find(t, 'skills').cell.panel, 'employee-list');
    assert.equal(T.find(t, 'skills').cell.controls, undefined);
});

test('§3 place: a panel into an empty container, its old cell gone; a new panel added', () => {
    const withEmpty = T.addSibling(layout(), 'employee-list');
    const c = T.find(withEmpty, 'root').cell.group.cells[1].id;
    const t = T.place(withEmpty, 'skills', c);
    assert.deepEqual(T.find(t, 'right').cell.group.cells.map(x => x.panel), ['employee-detail', 'assignment-summary']);
    assert.equal(T.find(t, c).cell.panel, 'skills');
    assert.equal(T.find(T.place(withEmpty, 'timeline', c), c).cell.panel, 'timeline');
    assert.throws(() => T.place(layout(), 'timeline', 'skills'), /not an empty container/);
});

test('§3 dock: on an edge in a group running that way, a sibling taking half that cell; else the cell split for it', () => {
    const t = T.dock(layout(), 'skills', 'employee-list', 'right');
    assert.deepEqual(T.find(t, 'root').cell.group.cells.map(c => c.panel ?? '(group)'), ['employee-list', 'skills', '(group)']);
    assert.deepEqual(T.find(t, 'root').cell.group.sizes, [20.84, 20.84, 58.33]);
    assert.deepEqual(T.find(t, 'right').cell.group.cells.map(c => c.panel), ['employee-detail', 'assignment-summary']);
    const below = T.dock(layout(), 'skills', 'employee-list', 'bottom');
    assert.deepEqual(shape(T.find(below, 'employee-list').cell), { vertical: ['employee-list', 'skills'], sizes: ['auto', 'auto'] });
    assert.deepEqual(T.check(below, PANELS), []);
});

test('a change kept only when the layout stays right, with the reason; undo and redo', () => {
    const l = layout(), h = T.history();
    const ok = T.tryChange(l, x => T.remove(x, 'skills'), PANELS);
    assert.equal(ok.bad, '');
    const refused = T.tryChange(l, x => { const n = structuredClone(x); T.find(n, 'skills').cell.panel = 'employee-list'; return n; }, PANELS);
    assert.equal(refused.bad, 'employee-list is on the page twice');
    assert.equal(T.tryChange(l, x => T.remove(x, 'root'), PANELS).bad, 'the root is not removed');
    T.record(h, l);
    const back = T.step(h, ok.next);
    assert.deepEqual(back, l);
    assert.deepEqual(T.step(h, back, false), ok.next);
    assert.equal(T.step(T.history(), l), null);
});

test('§4 a person\'s own: sizes and panels kept as what differs; used only while they fit the page, never a mix', () => {
    const l = layout();
    const mine = T.swap(T.resize(l, 'root', 0, 10), 'employee-list', 'skills');
    const kept = T.remember(l, mine);
    assert.deepEqual(kept, { sizes: { root: [51.67, 48.33] }, panels: { 'employee-list': 'skills', skills: 'employee-list' } });
    assert.deepEqual(T.personal(l, kept), mine);
    assert.equal(T.personal(l, { ...kept, sizes: { root: [50, 30, 20] } }), l, 'sizes that no longer fit: none of it');
    assert.equal(T.personal(l, { panels: { skills: 'employee-list' } }), l, 'a panel twice: none of it');
    assert.equal(T.personal(l, { panels: { gone: 'skills' } }), l, 'a cell the page no longer has: none of it');
    assert.equal(T.personal(l, {}), l);
});

test('a group arranged again: side by side, one above the other, tabs; its sizes follow', () => {
    const across = T.setArrangement(layout(), 'right', 'horizontal');
    assert.deepEqual(T.find(across, 'right').cell.group.sizes, [33.33, 33.33, 33.33]);
    assert.deepEqual(T.check(across, PANELS), []);
    const tabs = T.setArrangement(across, 'right', 'tabs');
    assert.equal(T.find(tabs, 'right').cell.group.presentation, 'tabs');
    assert.equal(T.find(tabs, 'right').cell.group.sizes, undefined);
    const down = T.setArrangement(tabs, 'right', 'vertical');
    assert.deepEqual(T.find(down, 'right').cell.group, T.find(layout(), 'right').cell.group);
    assert.throws(() => T.setArrangement(layout(), 'skills', 'tabs'), /not split/);
});

test('a cell moved earlier or later in its group, its size with it; made tabs', () => {
    const t = T.moveWithin(layout(), 'assignment-summary', -2);
    assert.deepEqual(T.find(t, 'right').cell.group.cells.map(c => c.panel), ['assignment-summary', 'employee-detail', 'skills']);
    const r = T.moveWithin(layout(), 'employee-list', 1);
    assert.deepEqual(T.find(r, 'root').cell.group.sizes, [58.33, 41.67]);
    assert.throws(() => T.moveWithin(layout(), 'employee-list', -1), /cannot move/);
    const tabs = T.makeTabs(layout(), 'skills');
    assert.deepEqual(shape(T.find(tabs, 'skills').cell), { tabs: ['skills', '·'], sizes: undefined });
    assert.deepEqual(T.check(tabs, PANELS), []);
});

test('a cell\'s size: a share (the others scaled to the rest), or as tall as its contents; people may resize it or not', () => {
    const t = T.setSize(layout(), 'employee-list', 30);
    assert.deepEqual(T.find(t, 'root').cell.group.sizes, [30, 70]);
    const three = T.split(layout(), 'employee-list', 'horizontal', 3);
    assert.deepEqual(T.find(T.setSize(three, T.find(three, 'employee-list').cell.group.cells[0].id, 50), 'employee-list').cell.group.sizes, [50, 25, 25]);
    assert.deepEqual(T.check(T.setSize(layout(), 'skills', 'auto'), PANELS), []);
    assert.equal(T.setSize(layout(), 'employee-list', 'auto') && T.check(T.setSize(layout(), 'employee-list', 'auto'))[0], 'root: "auto" is a height, for a vertical group');
    assert.throws(() => T.setSize(layout(), 'employee-list', 120), /between 0 and 100/);
    const fixed = T.setResizable(layout(), 'employee-list', false);
    assert.equal(T.find(fixed, 'employee-list').cell.resize, false);
    assert.equal(T.find(T.setResizable(fixed, 'employee-list', true), 'employee-list').cell.resize, undefined);
});

test('a group\'s panels under one title bar, or each its own; not for tabs', () => {
    const t = T.setTogether(layout(), 'right', true);
    assert.equal(T.find(t, 'right').cell.group.together, true);
    assert.deepEqual(T.check(t, PANELS), []);
    assert.equal(T.find(T.setTogether(t, 'right', false), 'right').cell.group.together, undefined);
    assert.throws(() => T.setTogether(T.setArrangement(layout(), 'right', 'tabs'), 'right', true), /only a group/);
});
