// The Help add-on in a browser (pages-extensions.md, add-ons): one "?" on a panel's title bar, its note the entity's
// description and then each described field the panel shows; no "?" beside a field, a column or a filter; none on a
// panel with nothing described. The sample with ?help=1 describes the employee and two of its fields.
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
const base = 'http://localhost:5187/';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5187 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

const open = async (query) => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.setDefaultTimeout(8000);
    await page.goto(base + query, { timeout: 60000 });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-panel="employee-list"] tbody tr').first().waitFor();
    return page;
};

test('one "?" on the title bar of a panel with descriptions; its note lists the entity, then its described fields', async () => {
    const page = await open('?help=1&employee=e1');
    await page.locator('[data-panel="employee-detail"] dt').first().waitFor();
    assert.equal(await page.locator('td .help-mark, th .help-mark, dt .help-mark, label .help-mark').count(), 0, 'none beside a field, a column or a filter');
    const list = page.locator('[data-panel="employee-list"]').first();
    assert.equal(await list.locator('h2 .help-mark').count(), 1, 'one on the list\'s title bar');
    assert.equal(await page.locator('[data-panel="employee-detail"] h2 .help-mark').count(), 1, 'one on the detail\'s');
    assert.equal(await page.locator('[data-panel="skills"] h2 .help-mark').count(), 0, 'none where nothing is described');

    const rows = await list.locator('tbody tr').count();
    await list.locator('h2 .help-mark').click();
    const note = page.getByRole('note');
    assert.match(await note.innerText(), /A person employed by the company\./);
    assert.deepEqual(await note.locator('li').allInnerTexts(), ['Full Name: As on their contract.', 'Department: Where they work now.']);
    assert.equal(await list.locator('tbody tr').count(), rows, 'the click does not fold the panel');
    await page.keyboard.press('Escape');
    assert.equal(await note.count(), 0, 'Esc closes it');
    await list.locator('h2 .help-mark').click();
    await page.locator('[data-panel="employee-list"] tbody tr').nth(1).click({ position: { x: 5, y: 5 } }).catch(() => {});
    assert.equal(await page.getByRole('note').count(), 0, 'a click outside closes it');
    await page.close();
});

test('without descriptions in the model, no "?" anywhere', async () => {
    const page = await open('');
    assert.equal(await page.locator('.help-mark').count(), 0);
    await page.close();
});
