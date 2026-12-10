// pages-extensions.md, core 1, the rest of it: controls, List hooks (control per column, toolbar, rowActions, empty),
// a panel type that reads its own data, page templates and pages of the application's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { sampleSource } from '../src/sources.js';
import { checkPage } from '../src/check.js';
import { controlFor } from '../src/controls.js';
import { Extensions, accepts } from '../src/extensions.js';
import { RuntimeModel } from '../src/runtime/RuntimeModel.js';
import { RuntimeSource } from '../src/runtime/RuntimeSource.js';
import { templatePages } from '../src/runtime/templates.js';
import { model, page, data } from './helpers.mjs';

const View = () => null;
const open = (pg, opts = {}) => { const s = sampleSource(data()); return createPage(pg, model(), { ...s, ...opts }).open('?employee=e3'); };

test('controls are registered: the built-ins first; one accepts fields by kind, role, type or the model\'s control; a second refused', () => {
    const reg = new Extensions();
    assert.deepEqual(reg.controls(), ['text', 'title', 'badge', 'date', 'number', 'contact', 'checkbox', 'link']);
    reg.add({ controls: [{ name: 'avatar', View, accepts: { kinds: ['attribute'], roles: ['contact'] } }] });
    assert.equal(reg.controls().at(-1), 'avatar');
    assert.throws(() => reg.add({ controls: [{ name: 'avatar', View }] }), /registered already/);
    assert.throws(() => reg.add({ controls: [{ name: 'x' }] }), /no name or no View/);
    const avatar = reg.control('avatar');
    assert.equal(accepts(avatar, { kind: 'attribute', role: 'contact' }, 'contact'), true);
    assert.equal(accepts(avatar, { kind: 'attribute', role: 'display-label' }, 'title'), false);
    assert.equal(accepts(avatar, { kind: 'relationship', role: 'contact' }, 'link'), false);
    assert.equal(accepts({ accepts: { controls: ['number'] } }, { kind: 'attribute' }, 'number'), true);
    assert.equal(accepts({}, { kind: 'relationship' }, 'link'), true, 'no accepts: any field');
});

test('a page names another control for a field; the page check refuses one not registered or not accepting it', async () => {
    Extensions.shared.add({ controls: [{ name: 'test-mailto', View, accepts: { roles: ['contact'] }, replaces: true }] });
    const pg = page();
    const email = pg.panels['employee-list'].select.find(s => s.field === 'email');
    email.control = 'test-mailto';
    assert.deepEqual(checkPage(pg, model()), []);
    const p = await open(pg);
    const f = p.view('employee-list').fields.find(x => x.field === 'email');
    assert.deepEqual([f.control, f.given], ['test-mailto', 'contact'], 'the model\'s control kept as given');
    const name = pg.panels['employee-list'].select.find(s => s.field === 'preferredName');
    name.control = 'test-mailto';
    pg.panels['employee-list'].select.find(s => s.field === 'status').control = 'nope';
    assert.deepEqual(checkPage(pg, model()).filter(x => x.startsWith('employee-list')), [
        'employee-list: the control test-mailto does not draw preferredName',
        'employee-list: status is drawn by nope, not a registered control',
    ]);
});

test('a control registered as the default draws every field it accepts, unless the page names another', () => {
    const e = model().entities.employee;
    const email = e.properties.find(x => x.role === 'contact');
    assert.equal(controlFor(email, e).control, 'contact');
    Extensions.shared.add({ controls: [{ name: 'test-default-contact', View, default: true, accepts: { roles: ['contact'] }, replaces: true }] });
    try {
        assert.equal(controlFor(email, e).control, 'test-default-contact');
        assert.equal(controlFor(e.properties.find(x => x.role === 'display-label'), e).control, 'title', 'one it does not accept: the model\'s');
    } finally {
        Extensions.shared.add({ controls: [{ name: 'test-default-contact', View, default: false, replaces: true }] });
    }
    assert.equal(controlFor(email, e).control, 'contact');
});

test('List hooks: operations above the list and on each row (each row its own, by authorize); its empty message; checked', async () => {
    const pg = page();
    Object.assign(pg.panels['employee-list'], { toolbar: ['employee.create'], rowActions: ['employee.transfer', 'employee.update-status'], empty: 'No one yet.' });
    assert.deepEqual(checkPage(pg, model()), []);
    const authorize = (q, byModel) => (q.operation === 'employee.transfer' && q.record?.status === 'on-leave' ? false : byModel);
    const p = await open(pg, { authorize, roles: ['hr-manager'] });
    const v = p.view('employee-list');
    assert.deepEqual(v.toolbar, ['employee.create']);
    assert.equal(v.empty, 'No one yet.');
    assert.deepEqual(v.rows.map(r => [r.key, r.actions]), [
        ['e1', ['employee.transfer', 'employee.update-status']],
        ['e2', ['employee.transfer', 'employee.update-status']],
        ['e3', ['employee.update-status']],
    ]);
    const q = await open(pg, { roles: ['employee'] });
    assert.deepEqual(q.view('employee-list').toolbar, [], 'not for these roles');
    assert.deepEqual(q.view('employee-list').rows[0].actions, []);
    pg.panels['employee-list'].toolbar = ['employee.nope'];
    pg.panels.skills.rowActions = ['employee.update'];
    assert.deepEqual(checkPage(pg, model()), ['employee-list: no operation employee.nope', 'skills: a list of items has no row actions']);
});

test('a panel type that reads its own data: the page reads nothing for it, checks no data for it, and it always draws', async () => {
    Extensions.shared.add({ panels: [{ type: 'TestOwn', Component: View, ownData: true, replaces: true }] });
    const pg = page();
    pg.panels.own = { type: 'TestOwn', entity: 'employee', from: 'elsewhere', title: 'Own' };
    assert.deepEqual(checkPage(pg, model(), data()).filter(x => x.startsWith('own')), [], 'its from is not the page data\'s');
    const p = await open(pg);
    assert.deepEqual(p.view('own'), { name: 'own', type: 'TestOwn', entity: 'employee', ownData: true });
    assert.equal(p.nothing('own'), false);
    const rpg = { panels: { list: { type: 'List', from: 'Order' }, own: { type: 'TestOwn', from: 'Elsewhere' } } };
    assert.deepEqual(RuntimeSource.forPage(rpg).lists, ['Order'], 'the runtime source does not read it');
});

test('page templates: the built-ins (dashboards, profiles) first, an application\'s added after; pages of its own are registered', () => {
    const m = RuntimeModel.from({
        Order: { title: 'Order', plural: 'Orders', key: 'id', display: 'number', attributes: { id: { type: 'uuid', generated: true }, number: { type: 'string' } },
            operations: { list: { action: 'list' }, get: { action: 'get' } }, relationships: {} },
    });
    const before = Object.keys(templatePages(m, {}));
    assert.ok(before.length >= 1, 'a profile for Order');
    Extensions.shared.add({ templates: [{ name: 'test-queues', pages: () => ({ 'my-queue': { title: 'My queue', panels: {} } }) , replaces: true }] });
    const after = Object.keys(templatePages(m, {}));
    assert.deepEqual(after, [...before, 'my-queue'], 'after the built-ins');
    assert.throws(() => Extensions.shared.add({ templates: [{ name: 'profiles', pages: () => ({}) }] }), /registered already/);
    assert.throws(() => Extensions.shared.add({ templates: [{ name: 'x' }] }), /no pages/);

    const reg = new Extensions();
    reg.add({ pages: [{ id: 'process-editor', title: 'Process editor', roles: ['designer'], Component: View }] });
    assert.deepEqual(reg.pages().map(p => p.id), ['process-editor']);
    assert.throws(() => reg.add({ pages: [{ id: 'process-editor', Component: View }] }), /registered already/);
    assert.throws(() => reg.add({ pages: [{ title: 'no id', Component: View }] }), /no id or no Component/);
});
