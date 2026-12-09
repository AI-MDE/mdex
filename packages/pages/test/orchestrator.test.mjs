// The Employee Directory run without a browser: one read of the page data, a choice through the address, each panel
// its part, an operation and the read after it. The source is the sample's page data, as one GET would give it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { model, page, data } from './helpers.mjs';

function source() {
    const db = data(), calls = [];
    return {
        calls,
        read: async url => { calls.push(['GET', url]); return structuredClone(db); },
        operate: async (op, args) => {
            calls.push([op, args]);
            if (op === 'employee.update-status') db.employees.find(e => e.id === args.id).status = args.status;
        },
    };
}

test('opened with no address: the page data read once, the first employee chosen, every panel its part', async () => {
    const s = source(), p = await createPage(page(), model(), s).open('/employees');
    assert.deepEqual(s.calls, [['GET', '/api/pages/employee-directory']]);
    assert.equal(p.address(), '?employee=e1');
    const list = p.view('employee-list');
    assert.deepEqual(list.rows.map(r => [r.key, r.chosen]), [['e1', true], ['e2', false], ['e3', false]]);
    assert.equal(p.view('employee-detail').record.preferredName, 'Avery Stone');
    assert.deepEqual(p.view('skills').rows.map(r => r.values['.']), ['Hiring']);
    assert.deepEqual(p.view('assignment-summary').rows, []);
});

test('opened by its address: that employee; choosing another reads nothing and changes the address', async () => {
    const s = source(), p = await createPage(page(), model(), s).open('/employees?employee=e2');
    assert.equal(p.view('employee-detail').record.preferredName, 'Jordan Lee');
    assert.deepEqual(p.view('skills').rows.map(r => r.values['.']), ['TypeScript', 'Security Training']);
    assert.deepEqual(p.view('assignment-summary').rows.map(r => r.values.projectName), ['Northwind HR portal', 'Contoso onboarding']);
    assert.equal(p.choose('employee', 'e3'), '?employee=e3');
    assert.deepEqual(p.view('assignment-summary').rows.map(r => r.values.projectName), ['Globex rollout']);
    assert.equal(s.calls.length, 1);
});

test('an address naming an employee not there: the first one', async () => {
    const p = await createPage(page(), model(), source()).open('?employee=gone');
    assert.equal(p.address(), '?employee=e1');
});

test('each field drawn from its property\'s role in the model, not from the page', async () => {
    const p = await createPage(page(), model(), source()).open();
    const f = Object.fromEntries(p.view('employee-detail').fields.map(x => [x.field, x]));
    assert.equal(f.preferredName.control, 'title');
    assert.equal(f.preferredName.edit, true);
    assert.equal(f.email.control, 'contact');
    assert.deepEqual(f.departmentName, { field: 'departmentName', label: 'Department', edit: false, bound: false, control: 'link', entity: 'department', options: ['People Operations', 'Engineering', 'Delivery', 'Finance'] });
    assert.deepEqual(f.status.values, ['onboarding', 'active', 'on-leave', 'inactive', 'terminated']);
    const a = Object.fromEntries(p.view('assignment-summary').fields.map(x => [x.field, x.control]));
    assert.deepEqual(a, { projectName: 'link', allocationPercent: 'number', status: 'badge', startDate: 'date', endDate: 'date' });
});

test('search in the list: name, email, department or skill', async () => {
    const p = await createPage(page(), model(), source()).open();
    assert.deepEqual(p.view('employee-list', 'security').rows.map(r => r.key), ['e2']);
    assert.deepEqual(p.view('employee-list', 'delivery').rows.map(r => r.key), ['e3']);
});

test('an operation, then the page data read again; the choice kept', async () => {
    const s = source(), p = await createPage(page(), model(), s).open('?employee=e2');
    await p.run('employee.update-status', { id: 'e2', status: 'on-leave' });
    assert.equal(s.calls.length, 3);
    assert.equal(s.calls[2][0], 'GET');
    assert.equal(p.view('employee-detail').record.status, 'on-leave');
    assert.equal(p.address(), '?employee=e2');
});

test('a panel\'s actions are its operations the person may run; one they may not is refused', async () => {
    const hr = await createPage(page(), model(), source()).open();
    assert.deepEqual(hr.view('employee-detail').actions, ['employee.update-status', 'employee.transfer']);
    const other = await createPage(page(), model(), { ...source(), roles: ['employee'] }).open();
    assert.deepEqual(other.view('employee-detail').actions, []);
    await assert.rejects(other.run('employee.update-status', { id: 'e1', status: 'inactive' }), /not allowed/);
});

test('back and forward: the context from the address, nothing read', async () => {
    const s = source(), p = await createPage(page(), model(), s).open('?employee=e1');
    p.choose('employee', 'e3');
    assert.equal(p.go('?employee=e1'), '?employee=e1');
    assert.equal(p.view('employee-detail').record.preferredName, 'Avery Stone');
    assert.equal(s.calls.length, 1);
});

test('a panel with nothing to show: a Detail with no record, a part that needs a choice there is none of; a list with no rows has', async () => {
    const empty = { employees: [], assignments: [] };
    const p = await createPage(page(), model(), { read: async () => empty, operate: async () => {} }).open();
    assert.equal(p.context.employee, null);
    assert.equal(p.nothing('employee-detail'), true);
    assert.equal(p.nothing('skills'), true);
    assert.equal(p.nothing('assignment-summary'), true);
    assert.equal(p.nothing('employee-list'), false);
    const full = await createPage(page(), model(), source()).open();
    assert.equal(full.nothing('employee-detail'), false);
    assert.equal(full.nothing('assignment-summary'), false, 'no assignments: "None." is something to say');
});
