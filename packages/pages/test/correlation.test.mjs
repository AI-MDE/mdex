// Correlation IDs (src/correlation.js; runtime 0.22.0): one per user action, sent with every call it makes as
// X-Correlation-Id; an error keeps the runtime's ID for it, to be found in the log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPage } from '../src/orchestrator.js';
import { sampleSource } from '../src/sources.js';
import { RuntimeSource } from '../src/runtime/RuntimeSource.js';
import { newCorrelationId, correlationOf } from '../src/correlation.js';
import { model, page, data } from './helpers.mjs';

test('an ID is new each time, and of the form the runtime takes', () => {
    const a = newCorrelationId(), b = newCorrelationId();
    assert.notEqual(a, b);
    assert.match(a, /^[A-Za-z0-9._:-]{1,128}$/);
    assert.equal(correlationOf(Object.assign(new Error('x'), { correlationId: 'c-1' })), 'c-1');
    assert.equal(correlationOf(new Error('x')), null);
});

/** A runtime: what each call sent as its ID; answers `answer(url, init)` or an empty list. */
const runtime = (answer = () => null) => {
    const sent = [];
    const fetchImpl = async (url, init) => {
        sent.push([`${init.method} ${url}`, init.headers['X-Correlation-Id']]);
        return answer(url, init) ?? { ok: true, status: 200, headers: new Headers(), json: async () => (init.method === 'GET' ? [] : { id: 'n1' }) };
    };
    return { sent, fetchImpl };
};

test('the runtime source: every list of one read under one ID; an operation under its action\'s ID, or one of its own', async () => {
    const { sent, fetchImpl } = runtime();
    const source = new RuntimeSource({ lists: ['Order', 'Customer'], fetchImpl });
    await source.read(undefined, { correlationId: 'load-1' });
    assert.deepEqual(sent.map(s => s[1]), ['load-1', 'load-1']);
    await source.read();
    assert.equal(sent[2][1], sent[3][1], 'a read without one: one of its own, for all its lists');
    assert.notEqual(sent[2][1], 'load-1');
    await source.operate('Order.ship', { id: 'o1' }, { correlationId: 'act-1' });
    await source.operate('Order.ship', { id: 'o2' });
    assert.equal(sent[4][1], 'act-1');
    assert.match(sent[5][1], /^[A-Za-z0-9-]+$/);
    assert.equal(source.calls.at(-1).correlationId, sent[5][1], 'kept with the call (the Workbench\'s calls)');
});

test('a refusal keeps the runtime\'s ID: from its body, else its header, else the one sent', async () => {
    const refuse = (body, headers = {}) => runtime(() => ({ ok: false, status: 422, headers: new Headers(headers), json: async () => body }));
    const caught = async r => { try { await new RuntimeSource({ lists: [], fetchImpl: r.fetchImpl }).operate('Order.ship', { id: 'o1' }, { correlationId: 'sent-1' }); } catch (e) { return e; } };
    const e1 = await caught(refuse({ message: 'Allocation would total 120%.', correlationId: 'body-1' }, { 'X-Correlation-Id': 'header-1' }));
    assert.match(e1.message, /Allocation would total 120%/);
    assert.equal(e1.correlationId, 'body-1');
    assert.equal((await caught(refuse({ message: 'No.' }, { 'X-Correlation-Id': 'header-1' }))).correlationId, 'header-1');
    assert.equal((await caught(refuse({ message: 'No.' }))).correlationId, 'sent-1');
});

/** The sample page on a source that records the ID each call was given. */
function traced() {
    const s = sampleSource(data()), calls = [];
    const source = {
        read: (d, ctx) => { calls.push(['read', ctx?.correlationId]); return s.read(d); },
        operate: (op, a, ctx) => { calls.push([op, ctx?.correlationId]); return s.operate(op, a); },
    };
    return { source, calls };
}

test('one action, one ID: a Save\'s calls and the read after it; an operation and the read after it; each action its own', async () => {
    const { source, calls } = traced();
    const p = await createPage(page(), model(), source).open('?employee=e2');
    const opened = calls[0][1];
    assert.ok(opened, 'the page read under an ID');
    calls.length = 0;
    p.edit('employee-detail', 'e2', 'preferredName', 'Jordan Lee-Park');
    p.edit('employee-detail', 'e1', 'preferredName', 'Avery');
    await p.save();
    assert.deepEqual(calls.map(c => c[0]), ['employee.update', 'employee.update', 'read']);
    assert.equal(new Set(calls.map(c => c[1])).size, 1, `one ID for the Save: ${calls.map(c => c[1]).join(', ')}`);
    assert.notEqual(calls[0][1], opened);
    const saved = calls[0][1];
    calls.length = 0;
    await p.run('employee.transfer', { id: 'e2', departmentName: 'Finance', positionTitle: 'Financial Analyst' });
    assert.deepEqual(calls.map(c => c[0]), ['employee.transfer', 'read']);
    assert.equal(calls[0][1], calls[1][1], 'the operation and its read');
    assert.notEqual(calls[0][1], saved, 'another action, another ID');
});
