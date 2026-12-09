// What people change on a page (docs/panels.md): edits in any panel kept as the page's draft and drawn over the data,
// records and items added and removed, all saved at once in order, a new parent before its children; what a panel may
// change, from the operations it names and the person's roles. The source is the sample's, in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { sampleSource } from '../src/sources.js';
import { checkPage } from '../src/check.js';
import { model, page, data } from './helpers.mjs';

function open(address = '', { roles, refuse } = {}) {
    const s = sampleSource(data(), { refuse }), calls = [];
    const traced = { read: s.read, operate: (op, a) => { calls.push([op, a?.action ?? '', a?.from ?? '']); return s.operate(op, a); }, roles };
    return createPage(page(), model(), traced).open(address).then(p => Object.assign(p, { calls, source: s }));
}

test('edits in two panels are the page\'s: drawn everywhere at once, nothing sent until saved, then one save', async () => {
    const p = await open('?employee=e2');
    p.edit('employee-detail', 'e2', 'preferredName', 'Jordan Lee-Park');
    p.edit('employee-detail', 'e2', 'positionTitle', 'Staff Engineer');
    assert.equal(p.view('employee-list').rows.find(r => r.key === 'e2').values.preferredName, 'Jordan Lee-Park', 'the list shows it too');
    assert.equal(p.dirty, true);
    assert.deepEqual(p.pending(), ['Jordan Lee-Park: preferredName, positionTitle changed']);
    assert.equal(p.calls.length, 0);
    p.edit('employee-detail', 'e2', 'positionTitle', 'Software Engineer');
    assert.deepEqual(p.pending(), ['Jordan Lee-Park: preferredName changed'], 'back as it was: no change');
    await p.save();
    assert.deepEqual(p.calls, [['employee.update', 'update', 'employees']]);
    assert.equal(p.dirty, false);
    assert.equal(p.view('employee-detail').record.preferredName, 'Jordan Lee-Park', 'read again: saved');
});

test('a new employee and a new assignment under them: the employee saved first, the assignment given their name as it is then', async () => {
    const p = await open('?employee=e1');
    const key = p.add('employee-list');
    assert.equal(p.context.employee, key, 'the new one chosen');
    assert.equal(p.view('employee-detail').isNew, true);
    assert.equal(p.view('employee-detail').record.status, 'onboarding', 'a status starts at the first');
    p.edit('employee-detail', key, 'preferredName', 'Sam');
    p.add('assignment-summary', { projectName: 'Northwind HR portal', allocationPercent: 50 });
    p.edit('employee-detail', key, 'preferredName', 'Sam Rivera');     // changed after the child was added
    assert.deepEqual(p.view('assignment-summary').rows.map(r => [r.values.projectName, r.isNew]), [['Northwind HR portal', true]]);
    await p.save();
    assert.deepEqual(p.calls.map(c => c.slice(0, 2)), [['employee.create', 'create'], ['assignment.propose', 'create']]);
    assert.match(p.context.employee, /^e\d+$/, 'the choice follows the saved one');
    assert.equal(p.view('employee-detail').record.preferredName, 'Sam Rivera');
    assert.deepEqual(p.view('assignment-summary').rows.map(r => r.values.allocationPercent), [50], 'under them by their name as saved');
});

test('a new record dropped takes what was added under it; nothing is sent', async () => {
    const p = await open();
    const key = p.add('employee-list');
    p.add('assignment-summary', { projectName: 'X' });
    p.remove('employee-list', key);
    assert.equal(p.dirty, false);
    assert.equal(p.context.employee, 'e1');
});

test('items of a record (its skills): added and taken away, saved as the record\'s change', async () => {
    const p = await open('?employee=e2');
    p.add('skills', { '.': 'Go' });
    p.remove('skills', 'TypeScript');
    assert.deepEqual(p.view('skills').rows.map(r => r.key), ['Security Training', 'Go']);
    assert.throws(() => p.add('skills', { '.': 'Go' }), /there already/);
    await p.save();
    assert.deepEqual(p.calls, [['employee.manage-skills', 'update', 'employees']], 'one change of the employee');
    assert.deepEqual(p.view('skills').rows.map(r => r.key), ['Security Training', 'Go']);
});

test('a record removed: struck through, the choice moves on, taken back, or saved', async () => {
    const pg = page();
    pg.panels['employee-list'].remove = 'employee.create';   // the model has no delete for employees: any operation, for the test
    const s = sampleSource(data());
    const p = await createPage(pg, model(), s).open('?employee=e1');
    p.remove('employee-list', 'e1');
    assert.deepEqual(p.view('employee-list').rows.filter(r => r.removed).map(r => r.key), ['e1']);
    assert.equal(p.context.employee, 'e2', 'a removed one is not chosen');
    p.restore('employee-list', 'e1');
    assert.equal(p.dirty, false);
    p.remove('employee-list', 'e3');
    await p.save();
    assert.deepEqual(p.view('employee-list').rows.map(r => r.key), ['e1', 'e2']);
});

test('what a panel may change: the operation it names, the person\'s roles; refused with the reason', async () => {
    const hr = await open();
    assert.equal(hr.view('employee-detail').may.update.ok, true);
    assert.equal(hr.view('assignment-summary').may.update.ok, false);
    assert.match(hr.view('assignment-summary').may.update.why, /names no operation/);
    assert.throws(() => hr.edit('employee-detail', 'e1', 'status', 'inactive'), /status is not to be edited/);
    const staff = await open('', { roles: ['staffing-manager'] });
    assert.equal(staff.view('employee-detail').may.update.ok, false);
    assert.match(staff.view('employee-detail').may.update.why, /employee\.update is not for your roles \(staffing-manager\)/);
    assert.throws(() => staff.edit('employee-detail', 'e1', 'preferredName', 'X'), /Not allowed/);
    assert.throws(() => staff.add('employee-list'), /Not allowed/);
    assert.equal(staff.view('assignment-summary').may.add.ok, true, 'a staffing manager may propose an assignment');
});

test('one change refused: those before it saved, it and the rest kept, the reason given', async () => {
    const p = await open('?employee=e2', { refuse: { 'employee.update': 'version conflict: changed by someone else' } });
    p.add('assignment-summary', { projectName: 'Y' });
    p.edit('employee-detail', 'e2', 'email', 'j@x.test');
    await assert.rejects(p.save(), /version conflict/);
    assert.deepEqual(p.pending(), ['Jordan Lee: email changed']);
    assert.deepEqual(p.view('assignment-summary').rows.map(r => [r.values.projectName, r.isNew]).at(-1), ['Y', false], 'the assignment saved');
});

test('the page check: an edited field needs an operation to update with; a named operation must be the model\'s', () => {
    const pg = page();
    delete pg.panels['employee-detail'].update;
    pg.panels['employee-detail'].operations = pg.panels['employee-detail'].operations.filter(o => o !== 'employee.update');
    pg.panels['skills'].add = 'employee.add-skill';
    const problems = checkPage(pg, model());
    assert.ok(problems.includes('employee-detail: preferredName is to be edited, but the panel names no operation to update with'), problems.join('\n'));
    assert.ok(problems.includes('skills: add with employee.add-skill, not an operation in the model'));
    assert.deepEqual(checkPage(page(), model()), []);
});

test('a link to another entity: its records to choose from, where the page says they are (lookups); none said: none', async () => {
    const p = await open('?employee=e2');
    const f = Object.fromEntries(p.view('employee-detail').fields.map(x => [x.field, x]));
    assert.deepEqual(f.departmentName.options, ['People Operations', 'Engineering', 'Delivery', 'Finance']);
    assert.deepEqual(f.positionTitle.options, ['HR Manager', 'Software Engineer', 'Project Manager', 'Financial Analyst']);
    assert.equal(Object.fromEntries(p.view('assignment-summary').fields.map(x => [x.field, x])).projectName.options.length, 4);
    assert.equal(f.email.options, undefined, 'not a link');
    const pg = page(); delete pg.lookups.department;
    const q = await createPage(pg, model(), sampleSource(data())).open();
    assert.equal(q.view('employee-detail').fields.find(x => x.field === 'departmentName').options, undefined);
    pg.lookups.skill = { from: 'skills', value: 'name' };
    assert.ok(checkPage(pg, model(), data()).includes('lookups: the page data has no skills (for skill)'));
});
