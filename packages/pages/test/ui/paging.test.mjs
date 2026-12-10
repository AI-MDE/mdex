// A list read a page at a time, in a browser (pages-extensions.md, core 2b): the sample's source pages the employee list
// two at a time (?paged=2). The pager; a header's sort sent to the source; a change on one page kept on another and
// saved; the title bar counts them all.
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
const base = 'http://localhost:5185/';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5185 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

async function open(address = '?paged=2') {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(8000);
    await page.goto(base + address, { timeout: 60000 });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-panel="employee-list"] tbody tr').first().waitFor();
    return page;
}
const list = page => page.locator('[data-panel="employee-list"]').first();
const names = async page => (await list(page).locator('tbody tr td:first-child').allInnerTexts()).map(s => s.trim());
const pager = page => list(page).getByRole('navigation', { name: 'Pages of employee-list' });

test('the pager: two at a time, the next and the last page, the count of all on the title bar', async () => {
    const page = await open();
    assert.deepEqual(await names(page), ['Avery Stone', 'Jordan Lee']);
    assert.match(await pager(page).innerText(), /1–2 of 3/);
    assert.equal(await list(page).locator('.count').first().innerText(), '3', 'the title bar counts them all, not the page');
    await pager(page).getByRole('button', { name: 'Next page' }).click();
    await page.waitForFunction(() => document.querySelector('[data-panel="employee-list"] tbody td')?.innerText.includes('Riley'));
    assert.deepEqual(await names(page), ['Riley Chen']);
    assert.match(await pager(page).innerText(), /3–3 of 3/);
    assert.equal(await pager(page).getByRole('button', { name: 'Next page' }).isDisabled(), true);
    await pager(page).getByRole('button', { name: 'First page' }).click();
    await page.waitForFunction(() => document.querySelector('[data-panel="employee-list"] tbody td')?.innerText.includes('Avery'));
    await page.close();
});

test('a header\'s sort is the source\'s: the first page of all of them sorted, not the page shown sorted', async () => {
    const page = await open();
    await list(page).locator('th', { hasText: 'Full Name' }).first().click();
    await list(page).locator('th', { hasText: 'Full Name' }).first().click();     // again: the other way
    await page.waitForFunction(() => document.querySelector('[data-panel="employee-list"] tbody td')?.innerText.includes('Riley'));
    assert.deepEqual(await names(page), ['Riley Chen', 'Jordan Lee'], 'Riley was on page 2: sorted by the source');
    await page.close();
});

test('a change on page 1 is kept while page 2 is shown, and one Save sends it', async () => {
    const page = await open('?paged=2&employee=e2');
    const detail = page.locator('[data-panel="employee-detail"]').first();
    await detail.getByLabel('Full Name').fill('Jordan Lee-Park');
    await pager(page).getByRole('button', { name: 'Next page' }).click();
    await page.waitForFunction(() => document.querySelector('[data-panel="employee-list"] tbody td')?.innerText.includes('Riley'));
    assert.equal(await detail.getByLabel('Full Name').inputValue(), 'Jordan Lee-Park', 'the chosen record, not on this page, keeps its change');
    await pager(page).getByRole('button', { name: 'Previous page' }).click();
    await page.waitForFunction(() => document.querySelector('[data-panel="employee-list"] tbody')?.innerText.includes('Lee-Park'));
    await page.getByRole('button', { name: /^Save/ }).click();
    await page.getByText(/Saved: 1 change/).waitFor();
    assert.deepEqual(await names(page), ['Avery Stone', 'Jordan Lee-Park']);
    await page.close();
});
