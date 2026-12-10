// pages-extensions.md, core 2c and 2d: operations that ask for input (a form from the model's inputs, checked before it is
// sent), and the application deciding who may (authorize), per operation and per record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { sampleSource } from '../src/sources.js';
import { Extensions } from '../src/extensions.js';
import { RuntimeModel } from '../src/runtime/RuntimeModel.js';
import { model, page, data } from './helpers.mjs';

function open(address = '?employee=e2', { authorize, roles, pg = page() } = {}) {
    const s = sampleSource(data()), calls = [];
    const traced = { read: s.read, operate: (op, a) => { calls.push([op, a?.action ?? '', a?.id ?? '']); return s.operate(op, a); }, roles, authorize };
    return createPage(pg, model(), traced).open(address).then(p => Object.assign(p, { calls }));
}

test('an operation\'s form: its inputs, each by its property\'s control and choices, its value the record\'s; none for one that asks for nothing', async () => {
    const p = await open();
    const f = p.form('employee.transfer', 'e2');
    assert.equal(f.title, 'Transfer');
    assert.deepEqual(f.fields.map(x => [x.name, x.label, x.control, x.required, x.value]), [
        ['departmentName', 'Department', 'link', true, 'Engineering'],
        ['positionTitle', 'Position', 'link', true, 'Software Engineer'],
    ]);
    assert.deepEqual(f.fields[0].options, ['People Operations', 'Engineering', 'Delivery', 'Finance'], 'the page\'s lookup of departments');
    assert.equal(p.form('employee.update-status', 'e2'), null, 'it asks for no input');
    assert.throws(() => p.form('employee.nope'), /no operation employee.nope/);
});

test('the input checked before it is sent: required, one of the choices; refused, nothing sent; right, sent and read again', async () => {
    const p = await open();
    assert.deepEqual(p.checkInput('employee.transfer', {}), ['Department is required', 'Position is required']);
    assert.deepEqual(p.checkInput('employee.transfer', { departmentName: 'Marketing', positionTitle: 'Software Engineer' }), ['Department: Marketing is not one of the choices']);
    await assert.rejects(p.run('employee.transfer', { id: 'e2', departmentName: 'Finance' }), /Not sent: Position is required/);
    assert.equal(p.calls.length, 0, 'nothing sent');
    await p.run('employee.transfer', { id: 'e2', departmentName: 'Finance', positionTitle: 'Financial Analyst' });
    assert.deepEqual(p.calls, [['employee.transfer', '', 'e2']]);
    assert.equal(p.view('employee-detail').record.departmentName, 'Finance', 'read again: transferred');
});

test('the application decides who may, per operation and per record; the model\'s answer is given to it', async () => {
    const asked = [];
    // HR may not edit or transfer someone on leave; nobody may remove; anything else as the model says
    const authorize = (q, byModel) => {
        asked.push([q.operation, q.record?.id ?? null, byModel]);
        if (q.operation === 'employee.transfer' || q.operation === 'employee.update') return q.record?.status === 'on-leave' ? { ok: false, why: 'someone on leave is changed by HR alone' } : byModel;
        if (/remove|delete/.test(q.operation)) return false;
        return byModel;
    };
    const pg = page();
    pg.panels['employee-list'].update = 'employee.update';                    // the list edits too: each row its own right
    const p = await open('?employee=e3', { authorize, roles: ['hr-manager'], pg });
    const detail = p.view('employee-detail');
    assert.equal(detail.may.update.ok, false);
    assert.equal(detail.may.update.why, 'someone on leave is changed by HR alone');
    assert.deepEqual(detail.actions, ['employee.update-status'], 'Transfer left out for this record');
    assert.throws(() => p.edit('employee-detail', 'e3', 'preferredName', 'R. Chen'), /Not allowed: someone on leave is changed by HR alone/);
    p.edit('employee-detail', 'e2', 'preferredName', 'Jordan M. Lee');   // another record: allowed
    assert.equal(p.dirty, true);
    const rows = p.view('employee-list').rows;
    assert.deepEqual(rows.map(r => [r.key, r.may.update]), [['e1', true], ['e2', true], ['e3', false]], 'each row its own');
    assert.deepEqual(p.may('employee.transfer', 'e3'), { ok: false, why: 'someone on leave is changed by HR alone' });
    assert.deepEqual(p.may('employee.transfer', 'e1'), { ok: true, why: '' });
    await assert.rejects(p.run('employee.transfer', { id: 'e3', departmentName: 'Finance', positionTitle: 'Financial Analyst' }), /not allowed: someone on leave/);
    assert.ok(asked.some(([op, id, m]) => op === 'employee.update' && id === 'e3' && m === true), 'the model\'s answer given (true for hr-manager)');

    const q = await open('?employee=e2', { authorize: () => false });
    assert.deepEqual(q.view('employee-detail').actions, [], 'nothing for anyone');
});

test('an application\'s own form for an operation is registered; a second one refused', () => {
    const reg = new Extensions();
    const Component = () => null;
    reg.add({ forms: [{ operation: 'employee.transfer', Component }] });
    assert.equal(reg.form('employee.transfer').Component, Component);
    assert.equal(reg.form('employee.update'), null);
    assert.throws(() => reg.add({ forms: [{ operation: 'employee.transfer', Component }] }), /registered already/);
    assert.throws(() => reg.add({ forms: [{ operation: 'x' }] }), /no operation or no Component/);
    reg.add({ forms: [{ operation: 'employee.transfer', Component, replaces: true }] });
});

test('the runtime model keeps an operation\'s inputs: the attributes it takes, required as the attribute is', () => {
    const m = RuntimeModel.from({
        Order: { title: 'Order', key: 'id', attributes: { id: { type: 'uuid', generated: true }, reason: { type: 'string', label: 'Reason', required: true }, note: { type: 'string' } },
            operations: { cancel: { action: 'method', title: 'Cancel', inputs: ['reason', 'note'] }, list: { action: 'list' } }, relationships: {} },
    });
    const cancel = m.entities.Order.operations.find(o => o.id === 'Order.cancel');
    assert.deepEqual(cancel.inputs, [{ name: 'reason', property: 'reason', required: true }, { name: 'note', property: 'note' }]);
    assert.equal(m.entities.Order.operations.find(o => o.id === 'Order.read-list').inputs, undefined);
});
