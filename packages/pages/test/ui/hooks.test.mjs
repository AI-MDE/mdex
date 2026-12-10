// The List hooks and a control of the application's own, in a browser (pages-extensions.md, core 1): the sample with
// ?hooks=1 has Transfer on each row of the employee list and draws the email by its user name.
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
const base = 'http://localhost:5186/';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5186 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

test('a row\'s operation opens its form above the list and is done for that row; a field drawn by a registered control', async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.setDefaultTimeout(8000);
    await page.goto(base + '?hooks=1', { timeout: 60000 });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const list = page.locator('[data-panel="employee-list"]').first();
    await list.locator('tbody tr').first().waitFor();
    assert.deepEqual(await list.locator('.user-name').allInnerTexts(), ['avery.stone', 'jordan.lee', 'riley.chen'], 'the email by its user name');
    const riley = list.locator('tbody tr', { hasText: 'Riley Chen' });
    await riley.getByRole('button', { name: /^Transfer/ }).click();
    assert.doesNotMatch(page.url(), /employee=e3/, 'the row\'s button does not choose the row');
    const form = list.getByRole('dialog', { name: 'Transfer' });
    assert.equal(await form.getByRole('combobox', { name: 'Department' }).inputValue(), 'Delivery', 'filled from that row');
    await form.getByRole('combobox', { name: 'Department' }).selectOption('Finance');
    await form.getByRole('combobox', { name: 'Position' }).selectOption('Financial Analyst');
    await form.getByRole('button', { name: 'Transfer' }).click();
    await page.getByRole('status').filter({ hasText: 'Transfer: done' }).waitFor();
    assert.match(await riley.innerText(), /Finance/);
    await page.close();
});
