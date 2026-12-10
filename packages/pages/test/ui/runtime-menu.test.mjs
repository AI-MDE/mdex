// RuntimeApp's menu in a browser: a panel on the left with the application, the person (initial, name, role) and the
// role's pages; « folds it to a rail of icons, kept in this browser; Sign out with logins, the role to act as without;
// a strip across the top on a narrow screen. The runtime's answers are the test's (web/runtime.html, origin /rt).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const savedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saved-'));
process.env.PAGES_SAVED_DIR = savedDir;
const { createServer } = await import('vite');
let server, browser;
const base = 'http://localhost:5188/runtime.html';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5188 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

// a runtime model as GET /model gives it: Customers open to all, Orders for clerks and managers
const crud = { get: { action: 'get' }, list: { action: 'list' }, create: { action: 'create' }, update: { action: 'update' }, delete: { action: 'delete' } };
const grants = roles => Object.fromEntries(Object.keys(crud).map(o => [o, Object.fromEntries(roles.map(r => [r, 'Yes']))]));
const model = {
    Customer: { title: 'Customer', plural: 'Customers', key: 'id', display: 'name', attributes: { id: { type: 'uuid', generated: true }, name: { type: 'string', label: 'Name' } }, operations: crud, relationships: {} },
    Order: { title: 'Order', plural: 'Orders', key: 'id', display: 'number', attributes: { id: { type: 'uuid', generated: true }, number: { type: 'string', label: 'Number' } },
        operations: crud, authorization: grants(['clerk', 'manager']), relationships: {} },
};
const rows = { Customer: [{ id: 'c1', name: 'Acme' }], Order: [{ id: 'o1', number: 'A-1' }] };

const open = async ({ me, query = '', width = 1300, kept } = {}) => {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(8000);
    const posts = [];
    await page.route('**/rt/**', r => {
        const u = new URL(r.request().url()), p = u.pathname.replace(/^\/rt/, '');
        if (r.request().method() === 'POST') { posts.push(p); return r.fulfill({ json: {} }); }
        const answer = p === '/model' ? model : p === '/meta' ? { application: 'Order desk', superUserRole: 'admin' } : p === '/meta/ui' ? { style: { accent: '#aa3300' }, profiles: { Order: { icon: '▦' } } }
            : p === '/auth/me' ? me : p === '/meta/ui/catalog' ? { pages: [] } : rows[decodeURIComponent(p.split('/').filter(Boolean).pop())] ?? [];
        return answer ? r.fulfill({ json: answer }) : r.fulfill({ status: 401, json: {} });
    });
    await page.goto(base + query, { timeout: 60000 });
    if (kept !== undefined) { await page.evaluate(k => localStorage.setItem('mde.pages.menu.rail', k), kept); await page.reload(); }
    await page.getByRole('navigation', { name: 'Pages' }).waitFor();
    await page.locator('.runtime-main [data-panel] tbody tr').first().waitFor();
    return { page, posts };
};

test('a panel on the left: the application, the person, the pages; the page chosen marked in the accent; Sign out', async () => {
    const { page, posts } = await open({ me: { id: 'u1', name: 'Ada Clerk', roles: ['clerk'] } });
    const side = page.getByRole('complementary', { name: 'Menu' });
    assert.match(await side.locator('.side-app').innerText(), /Order desk/);
    assert.equal(await side.locator('.avatar').innerText(), 'A');
    assert.match(await side.locator('.who').innerText(), /Ada Clerk\s+clerk/);
    const links = side.getByRole('navigation', { name: 'Pages' }).getByRole('link');
    assert.deepEqual(await links.locator('.lbl').allInnerTexts(), ['Customers', 'Orders'], 'the role\'s pages, in order');
    assert.deepEqual(await links.locator('.ico').allInnerTexts(), ['C', '▦'], 'its icon in ui.json, else its initial');
    const first = links.first();
    assert.equal(await first.getAttribute('aria-current'), 'page');
    assert.equal(await first.evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(170, 51, 0)', 'the accent of ui.json');
    const box = await side.boundingBox(), main = await page.locator('.runtime-main').boundingBox();
    assert.ok(box.x === 0 && Math.round(box.width) === 232 && main.x >= 232, 'on the left, the page right of it');
    await links.nth(1).click();
    assert.match(page.url(), /page=/);
    assert.equal(await links.nth(1).getAttribute('aria-current'), 'page');
    await side.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForLoadState();
    assert.deepEqual(posts, ['/auth/logout']);
    assert.equal(await side.locator('.side-act').count(), 0, 'no role to act as with logins');
    await page.close();
});

test('« folds it to a rail of icons with each page\'s title as its tooltip, kept in this browser; » opens it', async () => {
    const { page } = await open({ me: { id: 'u1', name: 'Ada Clerk', roles: ['clerk'] }, kept: '0' });
    const side = page.getByRole('complementary', { name: 'Menu' });
    await side.getByRole('button', { name: 'Collapse the menu' }).click();
    assert.equal(Math.round((await side.boundingBox()).width), 56);
    assert.equal(await side.locator('.who').isVisible(), false, 'the name hidden, the avatar shown');
    assert.equal(await side.locator('.avatar').isVisible(), true);
    const link = side.getByRole('link').first();
    assert.equal(await link.locator('.lbl').isVisible(), false);
    assert.equal(await link.getAttribute('title'), await link.locator('.lbl').textContent(), 'the title as its tooltip');
    await page.reload();
    await side.waitFor();
    assert.equal(Math.round((await side.boundingBox()).width), 56, 'kept after a reload');
    await side.getByRole('button', { name: 'Expand the menu' }).click();
    assert.equal(Math.round((await side.boundingBox()).width), 232);
    await page.close();
});

test('with no logins, the role to act as is in the panel, the super-user offered too; a strip across the top when narrow', async () => {
    const { page } = await open({ me: { id: 'Workbench user', name: 'Workbench user', roles: [] }, query: '?role=clerk', width: 600 });
    const side = page.getByRole('complementary', { name: 'Menu' });
    const act = side.getByRole('combobox', { name: 'Act as' });
    assert.equal(await act.inputValue(), 'clerk');
    assert.deepEqual(await act.locator('option').allInnerTexts(), ['admin', 'clerk', 'manager']);
    assert.equal(await side.getByRole('button', { name: 'Sign out' }).count(), 0);
    const box = await side.boundingBox(), main = await page.locator('.runtime-main').boundingBox();
    assert.ok(Math.round(box.width) === 600 && main.y >= box.y + box.height - 1, 'a strip, the page under it');
    await act.selectOption('manager');
    await page.waitForURL(/role=manager/);
    await page.close();
});

test('every call carries X-Correlation-Id, the application\'s load one ID; a failed load shows the runtime\'s ID, small', async () => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 800 } });
    page.setDefaultTimeout(8000);
    const ids = {};
    await page.route('**/rt/**', r => {
        const p = new URL(r.request().url()).pathname.replace(/^\/rt/, '');
        ids[p] = r.request().headers()['x-correlation-id'];
        const answer = p === '/model' ? model : p === '/meta' ? { application: 'Order desk' } : p === '/meta/ui' ? {}
            : p === '/auth/me' ? { name: 'Ada Clerk', roles: ['clerk'] } : p === '/meta/ui/catalog' ? { pages: [] } : rows[decodeURIComponent(p.split('/').pop())] ?? [];
        return r.fulfill({ json: answer });
    });
    await page.goto(base, { timeout: 60000 });
    await page.locator('.runtime-main [data-panel] tbody tr').first().waitFor();
    const load = ['/model', '/meta/ui', '/meta/ui/catalog', '/auth/me', '/meta'].map(p => ids[p]);
    assert.ok(load.every(Boolean) && new Set(load).size === 1, `the load's calls under one ID: ${load.join(', ')}`);
    assert.ok(ids['/api/Customer'] && ids['/api/Customer'] !== load[0], 'the page\'s read: another action');

    await page.unroute('**/rt/**');
    await page.route('**/rt/**', r => r.fulfill({ status: 500, headers: { 'X-Correlation-Id': 'from-header' }, json: { message: 'Broken', correlationId: 'run-42' } }));
    await page.reload();
    const alert = page.getByRole('alert');
    assert.match(await alert.innerText(), /500/);
    assert.equal(await alert.locator('.ref code').innerText(), 'run-42', 'the runtime\'s ID, from the body');
    await page.close();
});

test('a refused Save says why, with the runtime\'s ID; its calls and the read after it under one ID', async () => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 800 } });
    page.setDefaultTimeout(8000);
    const sent = [];
    await page.route('**/rt/**', r => {
        const p = new URL(r.request().url()).pathname.replace(/^\/rt/, ''), m = r.request().method();
        if (p.startsWith('/api/')) sent.push([m, p, r.request().headers()['x-correlation-id']]);
        if (m === 'PATCH') return r.fulfill({ status: 422, json: { message: 'Name is taken.', correlationId: r.request().headers()['x-correlation-id'] } });
        const answer = p === '/model' ? model : p === '/meta' ? {} : p === '/meta/ui' ? {}
            : p === '/auth/me' ? { name: 'Ada Clerk', roles: ['clerk'] } : p === '/meta/ui/catalog' ? { pages: [] } : rows[decodeURIComponent(p.split('/').pop())] ?? [];
        return r.fulfill({ json: answer });
    });
    await page.goto(base, { timeout: 60000 });
    await page.locator('.runtime-main [data-panel] tbody tr').first().click();
    await page.locator('.runtime-main dd input').first().fill('Acme Ltd');
    sent.length = 0;
    await page.getByRole('button', { name: /^Save/ }).click();
    const status = page.locator('.message.failed');
    await status.waitFor();
    assert.match(await status.innerText(), /Not saved: Name is taken\./);
    const patch = sent.find(s => s[0] === 'PATCH');
    assert.equal(await status.locator('.ref code').innerText(), patch[2], 'the ID the runtime returned, the one sent');
    const reads = sent.filter(s => s[0] === 'GET');
    assert.ok(reads.length > 0 && reads.every(s => s[2] === patch[2]), `the read after the Save under its ID: ${JSON.stringify(sent)}`);
    await page.close();
});
