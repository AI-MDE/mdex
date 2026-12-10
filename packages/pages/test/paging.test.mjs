// pages-extensions.md, core 2: plain values in the page's context (2a), and panels read a page at a time (2b): from a
// source that can (readPage, its capabilities), or the whole list paged here; the draft kept across pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { sampleSource, pageQuery } from '../src/sources.js';
import { checkPage } from '../src/check.js';
import { model, page, data } from './helpers.mjs';

// the sample's three employees and nine more: twelve, e1 … e12
function twelve() {
    const d = data();
    const names = ['Blake Moss', 'Casey Hart', 'Dana Ford', 'Emery Cole', 'Finley Ross', 'Gray Lane', 'Harper Vale', 'Indy Park', 'Jules Ward'];
    names.forEach((n, i) => d.employees.push({ ...d.employees[0], id: `e${i + 4}`, preferredName: n, legalName: n, email: `${n.split(' ')[0].toLowerCase()}@example.test`,
        status: i % 3 ? 'active' : 'on-leave', hireDate: `20${String(15 + i).padStart(2, '0')}-01-10`, skills: [] }));
    return d;
}
function paged(size = 5) {
    const pg = page();
    pg.panels['employee-list'].read = { pageSize: size };
    return pg;
}
// a source that pages employees itself (capabilities as given); every call traced
function open(address = '', { pg = paged(), capabilities, refuse, local = false } = {}) {
    const s = sampleSource(twelve(), { refuse, paged: local ? null : { lists: ['employees'], capabilities } }), calls = [];
    const traced = { ...s,
        readPage: s.readPage && ((from, q) => { calls.push(['page', from, q]); return s.readPage(from, q); }),
        readOne: s.readOne && ((from, id) => { calls.push(['one', from, id]); return s.readOne(from, id); }),
        operate: (op, a) => { calls.push([op, a?.action ?? '', a?.id ?? '']); return s.operate(op, a); } };
    return createPage(pg, model(), traced).open(address).then(p => Object.assign(p, { calls }));
}
const names = v => v.rows.map(r => r.values.preferredName);
async function drawn(p, name, term, sort) { p.view(name, term, sort); await p.settled(); return p.view(name, term, sort); }

test('a list paged here: the whole list read once, shown a page at a time; a sort or a search starts again at the first', async () => {
    const p = await open('', { local: true });
    let v = p.view('employee-list');
    assert.deepEqual(v.paging, { offset: 0, size: 5, total: 12, loading: false, error: '', server: false });
    assert.equal(v.rows.length, 5);
    p.pageTo('employee-list', 10);
    v = p.view('employee-list');
    assert.equal(v.rows.length, 2, 'the last page: 2 of 12');
    p.pageTo('employee-list', 7);
    assert.equal(p.view('employee-list').paging.offset, 5, 'a page starts at a whole page');
    v = p.view('employee-list', '', { field: 'preferredName', dir: 'desc' });
    assert.equal(v.paging.offset, 0, 'sorted: from the first page again');
    assert.deepEqual(names(v), ['Riley Chen', 'Jules Ward', 'Jordan Lee', 'Indy Park', 'Harper Vale'], 'sorted before it is cut');
    v = p.view('employee-list', 'ross');
    assert.deepEqual(names(v), ['Finley Ross'], 'searched before it is cut');
    assert.equal(p.reads, 1);
    assert.equal(p.calls.length, 0, 'no page read: the source cannot');
});

test('a list paged by the source: read a page at a time, its sort and search sent; the page\'s one read leaves it out', async () => {
    const p = await open();
    let v = p.view('employee-list');
    assert.equal(v.paging.loading, true, 'read when first drawn');
    v = await drawn(p, 'employee-list');
    assert.deepEqual(v.paging, { offset: 0, size: 5, total: 12, loading: false, error: '', server: true });
    assert.deepEqual(names(v), ['Avery Stone', 'Jordan Lee', 'Riley Chen', 'Blake Moss', 'Casey Hart']);
    assert.equal(p.pageReads, 1);
    v = await drawn(p, 'employee-list');
    assert.equal(p.pageReads, 1, 'drawn again: not read again');
    p.pageTo('employee-list', 5);
    v = await drawn(p, 'employee-list');
    assert.deepEqual(names(v), ['Dana Ford', 'Emery Cole', 'Finley Ross', 'Gray Lane', 'Harper Vale']);
    v = await drawn(p, 'employee-list', 'ar', { field: 'preferredName', dir: 'asc' });
    const [, , q] = p.calls.at(-1);
    assert.deepEqual(q, { offset: 0, limit: 5, filters: [], search: [{ fields: ['preferredName', 'email', 'departmentName', 'skills'], text: 'ar' }], sort: { field: 'preferredName', dir: 'asc' } });
    assert.deepEqual(names(v), ['Casey Hart', 'Harper Vale', 'Indy Park', 'Jules Ward'], 'the source searched and sorted');
    assert.equal(v.paging.total, 4);
});

test('a change on one page is kept while another is shown, and saved', async () => {
    const p = await open('?employee=e2');
    await drawn(p, 'employee-list');
    p.edit('employee-detail', 'e2', 'preferredName', 'Jordan Lee-Park');
    p.pageTo('employee-list', 5);
    let v = await drawn(p, 'employee-list');
    assert.ok(!names(v).includes('Jordan Lee-Park'), 'not on this page');
    assert.equal(p.dirty, true);
    assert.equal(p.view('employee-detail').record.preferredName, 'Jordan Lee-Park', 'the detail still shows the change');
    p.pageTo('employee-list', 0);
    v = await drawn(p, 'employee-list');
    assert.equal(names(v)[1], 'Jordan Lee-Park', 'back: the change drawn over the page as read again');
    await p.save();
    assert.deepEqual(p.calls.filter(c => c[0] === 'one'), [['one', 'employees', 'e2']], 'chosen, not on page 2: read alone, for its detail');
    assert.deepEqual(p.calls.filter(c => c[0] !== 'page' && c[0] !== 'one'), [['employee.update', 'update', 'e2']]);
    v = await drawn(p, 'employee-list');
    assert.equal(names(v)[1], 'Jordan Lee-Park', 'saved, and the page read again');
    assert.equal(p.dirty, false);
});

test('a record chosen that is not on the page shown is read alone; the page is not moved to it', async () => {
    const p = await open('?employee=e11');
    await drawn(p, 'employee-list');
    assert.equal(p.context.employee, 'e11', 'kept: it may be on another page');
    await p.settled();
    assert.deepEqual(p.calls.filter(c => c[0] === 'one'), [['one', 'employees', 'e11']]);
    assert.equal(p.view('employee-detail').record.preferredName, 'Indy Park');
    assert.ok(!names(p.view('employee-list')).includes('Indy Park'), 'the list shows its own page');
    const q = await open('');
    await drawn(q, 'employee-list');
    assert.equal(q.context.employee, 'e1', 'nothing chosen: the first record, once the page has come');
});

test('what the source cannot do is done here, on the page it gave; a page it refuses hides the panel', async () => {
    const pg = paged();
    pg.panels.filter = { type: 'Filter', entity: 'employee', title: 'Filter', filters: [{ field: 'status', op: 'equals' }], search: ['preferredName'] };
    const p = await open('', { pg, capabilities: { search: false, sort: false, filters: ['contains'] } });
    p.filter('status', 'active');
    p.filter('q', 'a');
    const v = await drawn(p, 'employee-list', '', { field: 'preferredName', dir: 'desc' });
    const [, , q] = p.calls.at(-1);
    assert.deepEqual([q.filters, q.search, q.sort], [[], [], null], 'none of it sent');
    assert.ok(v.rows.every(r => r.values.status === 'active' && /a/i.test(r.values.preferredName)), 'applied here');
    const shown = names(v);
    assert.deepEqual(shown, [...shown].sort().reverse(), 'sorted here');

    const r = await open('', { refuse: { 'read employees': 'Not for your roles' } });
    await drawn(r, 'employee-list');
    assert.equal(r.nothing('employee-list'), true);
});

test('a source that pages by a cursor: no total, whether there is more', async () => {
    const pg = paged(5);
    const s = sampleSource(twelve(), { paged: { lists: ['employees'] } });
    const cursorSource = { ...s, readPage: async (from, q) => { const r = await s.readPage(from, q); return { rows: r.rows, more: q.offset + r.rows.length < r.total }; } };
    const p = await createPage(pg, model(), cursorSource).open('');
    let v = await drawn(p, 'employee-list');
    assert.equal(v.paging.total, null);
    assert.equal(v.paging.more, true);
    p.pageTo('employee-list', 10);
    v = await drawn(p, 'employee-list');
    assert.equal(v.paging.more, false, 'the last page');
});

test('a where the source applied is not applied again: a condition on something the records do not hold', async () => {
    const pg = paged(5);
    pg.context.mine = { value: ['yes'] };
    pg.panels['employee-list'].where = { mine: '{mine}' };     // the source knows whose they are; the records do not say
    const s = sampleSource(twelve(), { paged: { lists: ['employees'] } });
    const asked = [];
    const mineOnly = { ...s, capabilities: { ...s.capabilities, filters: ['equals'] },
        readPage: async (from, q) => { asked.push(q.filters); const r = await s.readPage(from, { ...q, filters: [] }); return { rows: r.rows.slice(0, 2), total: 2 }; } };
    const p = await createPage(pg, model(), mineOnly).open('?mine=yes');
    const v = await drawn(p, 'employee-list');
    assert.deepEqual(asked.at(-1), [{ field: 'mine', op: 'equals', value: 'yes' }]);
    assert.equal(v.rows.length, 2, 'the source\'s two, not none');
});

test('pageQuery answers a page over records in memory: filtered, searched, sorted, cut', () => {
    const rows = twelve().employees;
    const r = pageQuery(rows, { offset: 2, limit: 3, filters: [{ field: 'status', op: 'equals', value: 'active' }], search: [{ fields: ['email'], text: 'example' }], sort: { field: 'hireDate', dir: 'desc' } });
    assert.equal(r.total, 8);
    assert.deepEqual(r.rows.map(x => x.hireDate), ['2022-01-10', '2021-03-01', '2020-01-10']);
});

test('plain context values: set by any panel, used by a where, kept in the address; empty is no condition', async () => {
    const pg = page();
    pg.context.status = { value: ['active', 'on-leave'] };
    pg.context.hired = { value: 'range' };
    pg.panels['employee-list'].where = { status: '{status}', hireDate: '{hired}' };
    assert.deepEqual(checkPage(pg, model()), []);
    const p = await open('', { pg, local: true });
    assert.equal(p.view('employee-list').rows.length, 12, 'nothing set: no condition');
    assert.equal(p.nothing('employee-list'), false);
    assert.equal(p.set('status', 'on-leave'), '?employee=e1&status=on-leave');
    assert.deepEqual(names(p.view('employee-list')), ['Riley Chen', 'Blake Moss', 'Emery Cole', 'Harper Vale']);
    p.set('hired', '2016-01-01..2019-12-31');
    assert.deepEqual(names(p.view('employee-list')), ['Emery Cole'], 'a range: from..to');
    p.set('hired', '..2016-01-01');
    assert.deepEqual(names(p.view('employee-list')), ['Blake Moss'], 'a range open at one end');
    assert.throws(() => p.set('status', 'retired'), /not one of active, on-leave/);
    assert.throws(() => p.set('nope', 'x'), /not in the page's context/);
    p.set('status', '');
    assert.equal(p.context.status, null);
    const q = await open('?status=active&hired=2022-01-01..', { pg, local: true });
    assert.deepEqual(names(q.view('employee-list')), ['Jordan Lee', 'Indy Park', 'Jules Ward'], 'from the address');

    // sent to a source that pages: as filters
    const s = await open('?status=active&hired=2020-01-01..2021-12-31', { pg: { ...pg, panels: { ...pg.panels, 'employee-list': { ...pg.panels['employee-list'], read: { pageSize: 5 } } } } });
    await drawn(s, 'employee-list');
    assert.deepEqual(s.calls.at(-1)[2].filters, [{ field: 'status', op: 'equals', value: 'active' }, { field: 'hireDate', op: 'from', value: '2020-01-01' }, { field: 'hireDate', op: 'to', value: '2021-12-31' }]);
    assert.deepEqual(names(s.view('employee-list')), ['Avery Stone', 'Gray Lane']);

    // required: no value, nothing to show
    pg.context.status.required = true;
    const t = await open('', { pg, local: true });
    assert.equal(t.nothing('employee-list'), true);
});

test('the page check: a context value of a known kind; read.pageSize a number, not on a Detail or a list of items', () => {
    const pg = page();
    pg.context.when = { value: 'yesterday' };
    pg.context.none = { value: [] };
    pg.panels['employee-list'].read = { pageSize: 0 };
    pg.panels['employee-detail'].read = { pageSize: 10 };
    pg.panels.skills.read = { pageSize: 10 };
    pg.panels['employee-list'].chooses = 'when';
    assert.deepEqual(checkPage(pg, model()).filter(x => !/layout/.test(x)), [
        'context when: a value is one of string, date, number, range, or a list of its values',
        'context none: a value is one of string, date, number, range, or a list of its values',
        'employee-list: chooses when, a value, not a record (set it with set())',
        'employee-list: read.pageSize is a number of records, more than 0',
        'employee-detail: a Detail is not read a page at a time',
        'skills: a list of items is not read a page at a time',
    ]);
    const ok = paged();
    assert.deepEqual(checkPage(ok, model(), { ...data(), employees: undefined }).filter(x => /employee-list/.test(x)), [], 'a paged list is read apart: not looked for in the page data');
});
