// The Share component in a browser (react/Share.jsx, react/Inbox.jsx; mde specs/design/framework/share-component.md):
// the Share button in a page's header and its three choices; a note on the page and on an element pointed at; its
// thread beside the page; a message to a team member found by name; the Messages page with the number unread, a
// message marked read when opened; with no logins, notes only, kept in the browser. The runtime's answers are the
// test's (web/runtime.html, origin /rt).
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
const base = 'http://localhost:5193/runtime.html';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5193 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

const crud = { get: { action: 'get' }, list: { action: 'list' }, create: { action: 'create' }, update: { action: 'update' }, delete: { action: 'delete' } };
const model = {
    Customer: { title: 'Customer', plural: 'Customers', key: 'id', display: 'name', attributes: { id: { type: 'uuid', generated: true }, name: { type: 'string', label: 'Name' } }, operations: crud, relationships: {} },
};
const rows = { Customer: [{ id: 'c1', name: 'Acme' }, { id: 'c2', name: 'Globex' }] };
const ALL_ON = { logins: true, annotations: true, sharedNotes: true, messaging: true, sharing: true, agent: true };
const ADA = { id: 'u1', name: 'Ada Clerk', roles: ['clerk'] };

/** The application with the test's runtime: its Share settings, its notes and messages kept here, each call noted. */
const open = async ({ settings = ALL_ON, me = ADA, inbox = [], query = '' } = {}) => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 800 } });
    page.setDefaultTimeout(8000);
    const calls = [], threads = [];
    await page.route('**/rt/**', async r => {
        const req = r.request(), u = new URL(req.url()), p = u.pathname.replace(/^\/rt/, ''), method = req.method();
        const body = req.postData() ? JSON.parse(req.postData()) : undefined;
        if (p.startsWith('/api/share') || p.startsWith('/api/annotations') || p.startsWith('/api/people') || p.startsWith('/api/messages')) calls.push({ method, path: p + u.search, body });
        if (p === '/api/share') return r.fulfill({ json: settings });
        if (p === '/api/annotations' && method === 'GET') return r.fulfill({ json: threads.filter(t => t.page === u.searchParams.get('page')) });
        if (p === '/api/annotations' && method === 'POST') {
            const t = { id: `t${threads.length + 1}`, ...body, element: body.element ?? null, status: 'open', author: { id: me.id, name: me.name }, comments: [{ n: 1, author: { id: me.id, name: me.name }, text: body.text, createdAt: new Date().toISOString() }] };
            threads.push(t);
            return r.fulfill({ status: 201, json: t });
        }
        if (p === '/api/people') return r.fulfill({ json: [{ id: 'u2', name: 'Grace Hopper', roles: ['manager'] }, { id: 'u3', name: 'Alan Turing', roles: ['clerk'] }].filter(x => x.name.toLowerCase().includes((u.searchParams.get('q') ?? '').toLowerCase())) });
        if (p === '/api/messages' && method === 'GET') return r.fulfill({ json: u.searchParams.get('box') === 'sent' ? [] : inbox });
        if (p === '/api/messages' && method === 'POST') return r.fulfill({ status: 201, json: { id: 'm9', ...body } });
        if (p.startsWith('/api/messages/') && method === 'PATCH') {
            const m = inbox.find(x => x.id === decodeURIComponent(p.split('/').pop()));
            if (m) m.readAt = new Date().toISOString();
            return r.fulfill({ json: m });
        }
        if (p.startsWith('/api/annotations') || p.startsWith('/api/messages')) return r.fulfill({ json: [] });
        if (method === 'POST') return r.fulfill({ json: {} });
        const answer = p === '/model' ? model : p === '/meta' ? { application: 'Desk' } : p === '/meta/ui' ? {} : p === '/auth/me' ? me : p === '/meta/ui/catalog' ? { pages: [] }
            : rows[decodeURIComponent(p.split('/').filter(Boolean).pop())] ?? [];
        return answer ? r.fulfill({ json: answer }) : r.fulfill({ status: 401, json: {} });
    });
    await page.goto(base + query, { timeout: 60000 });
    await page.getByRole('navigation', { name: 'Pages' }).waitFor();
    return { page, calls, threads };
};

test('the Share button offers Note, Message and Share; a note on the page is saved and listed beside it', async () => {
    const { page, calls } = await open();
    await page.locator('.runtime-main [data-panel] tbody tr').first().waitFor();
    const header = page.locator('.page header');
    await header.getByRole('button', { name: 'Share', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Share' });
    assert.deepEqual(await panel.locator('.share-menu b').allInnerTexts(), ['Note', 'Message', 'Share']);
    await panel.getByRole('button', { name: /^Note/ }).click();
    await panel.getByRole('textbox', { name: 'The note' }).fill('This list needs a total');
    await panel.getByRole('radio', { name: /Shared: everyone/ }).check();
    await panel.getByRole('button', { name: 'Save' }).click();
    const post = calls.find(c => c.method === 'POST' && c.path === '/api/annotations');
    assert.equal(post.body.text, 'This list needs a total');
    assert.equal(post.body.shared, true);
    assert.ok(post.body.page, 'on the page shown');
    const list = page.getByRole('complementary', { name: 'Notes on this page' });
    await list.waitFor();
    assert.match(await list.innerText(), /This list needs a total/);
    assert.match(await header.locator('.share-count').innerText(), /1/, 'the count of the page\'s notes');
    await page.close();
});

test('Point at something: the page dims, a click picks the element, the note is on it and marked there', async () => {
    const { page, calls } = await open();
    const cell = page.locator('.runtime-main [data-panel] tbody tr').first().locator('td').first();
    await cell.waitFor();
    await page.locator('.page header').getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('dialog', { name: 'Share' }).getByRole('button', { name: /^Note/ }).click();
    await page.getByRole('button', { name: 'Point at something…' }).click();
    await page.getByRole('status').filter({ hasText: 'Click the part of the page' }).waitFor();
    assert.ok(await page.evaluate(() => document.body.classList.contains('share-picking')), 'the page dims');
    await cell.click();
    const panel = page.getByRole('dialog', { name: 'Share' });
    assert.ok(await panel.getByRole('radio', { name: /^On td/ }).isChecked(), 'the note is on the element pointed at');
    await panel.getByRole('textbox', { name: 'The note' }).fill('Spelled wrong');
    await panel.getByRole('button', { name: 'Save' }).click();
    const post = calls.find(c => c.method === 'POST' && c.path === '/api/annotations');
    assert.equal(post.body.element.tag, 'td');
    assert.ok(post.body.element.path.endsWith('td:nth-of-type(1)'), 'its DOM path');
    assert.equal(await page.locator('.share-marker:not(.static)').innerText(), '1', 'a numbered marker on the element');
    await page.close();
});

test('a message to a team member found by name, about this page', async () => {
    const { page, calls } = await open();
    await page.locator('.runtime-main [data-panel] tbody tr').first().waitFor();
    await page.locator('.page header').getByRole('button', { name: 'Share', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Share' });
    await panel.getByRole('button', { name: /^Message/ }).click();
    await panel.getByRole('searchbox', { name: 'To' }).fill('gra');
    await panel.getByRole('listbox', { name: 'Team members' }).getByRole('button', { name: /Grace Hopper/ }).click();
    await panel.getByRole('textbox', { name: 'The message' }).fill('Can you check Acme?');
    await panel.getByRole('button', { name: 'Send' }).click();
    await panel.getByRole('status').filter({ hasText: 'Sent' }).waitFor();
    const post = calls.find(c => c.method === 'POST' && c.path === '/api/messages');
    assert.deepEqual(post.body.to, ['u2']);
    assert.equal(post.body.text, 'Can you check Acme?');
    assert.ok(post.body.about.page);
    assert.match(post.body.link, /^\?/, 'a link to this page as it is now');
    await page.close();
});

test('Messages in the menu with the number unread; opening one marks it read', async () => {
    const inbox = [{ id: 'm1', from: { id: 'u2', name: 'Grace Hopper' }, to: [{ id: 'u1', name: 'Ada Clerk' }], text: 'Look at this customer', link: '?page=customer&customer=c2', sentAt: new Date().toISOString(), readAt: null }];
    const { page, calls } = await open({ inbox });
    const menu = page.getByRole('navigation', { name: 'Pages' });
    const messages = menu.getByRole('link', { name: /Messages/ });
    await messages.locator('.badge').waitFor();
    assert.equal(await messages.locator('.badge').innerText(), '1');
    await messages.click();
    const item = page.locator('.inbox-list li').first();
    assert.ok(await item.evaluate(e => e.classList.contains('unread')));
    await item.getByRole('button').first().click();
    assert.ok(calls.some(c => c.method === 'PATCH' && c.path === '/api/messages/m1'), 'marked read');
    assert.equal(await item.getByRole('link', { name: /Open the page/ }).getAttribute('href'), '?page=customer&customer=c2');
    await messages.locator('.badge').waitFor({ state: 'detached' });
    await page.close();
});

test('with no logins: Note only, kept in this browser', async () => {
    const { page, calls } = await open({ settings: { logins: false, annotations: true, sharedNotes: false, messaging: false, sharing: false, agent: false }, me: null, query: '?role=clerk' });
    await page.locator('.runtime-main [data-panel] tbody tr').first().waitFor();
    assert.equal(await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: /Messages/ }).count(), 0, 'no Messages page');
    await page.locator('.page header').getByRole('button', { name: 'Share', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Share' });
    assert.deepEqual(await panel.locator('.share-menu b').allInnerTexts(), ['Note']);
    await panel.getByRole('button', { name: /^Note/ }).click();
    assert.equal(await panel.getByRole('radio', { name: /Shared/ }).count(), 0, 'private only');
    await panel.getByRole('textbox', { name: 'The note' }).fill('Kept here');
    await panel.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('complementary', { name: 'Notes on this page' }).waitFor();
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('mde.pages.notes')));
    assert.equal(kept[0].comments[0].text, 'Kept here');
    assert.ok(!calls.some(c => c.method === 'POST'), 'nothing sent to the runtime');
    await page.close();
});
