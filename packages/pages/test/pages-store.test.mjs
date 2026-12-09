// A page's layout saved for everyone, checked first; back to the original.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPagesStore } from '../src/server/pages-store.js';
import { remove } from '../src/tree.js';
import { model } from './helpers.mjs';

const saved = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
const store = createPagesStore({ pagesDir: new URL('../samples/hrdemo/pages', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), savedDir: saved, model: model() });
test.after(() => fs.rmSync(saved, { recursive: true, force: true }));

test('a layout saved for everyone: the page as used has it; back to the original', () => {
    const { page, saved: was } = store.get('employee-directory');
    assert.equal(was, false);
    const layout = structuredClone(page.layout);
    layout.group.sizes = [30, 70];
    assert.deepEqual(store.save('employee-directory', layout), { ok: true });
    assert.deepEqual(store.get('employee-directory').page.layout.group.sizes, [30, 70]);
    assert.deepEqual(store.list(), [{ id: 'employee-directory', title: 'Employee directory', saved: true }]);
    assert.equal(store.reset('employee-directory'), true);
    assert.deepEqual(store.get('employee-directory').page.layout.group.sizes, [41.67, 58.33]);
});

test('a layout that is not right is refused, with what is wrong, and nothing written', () => {
    const { page } = store.get('employee-directory');
    assert.deepEqual(store.save('employee-directory', null), { ok: false, problems: ['The layout has no root cell'] });
    const twice = structuredClone(page.layout);
    twice.group.cells[0].panel = 'skills';
    assert.deepEqual(store.save('employee-directory', twice).problems, ['skills is on the page twice']);
    assert.equal(store.get('employee-directory').saved, false);
    assert.equal(store.save('../etc', page.layout).ok, false);
    assert.equal(store.get('nope'), null);
});
