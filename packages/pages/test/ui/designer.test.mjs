// The page designer on the Employee Directory, in a browser (docs/layout.md §3, §5): every change of the tree through
// the screen, a refused one, undo and redo, saved for everyone, back to the original.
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
const base = 'http://localhost:5183/';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5183 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

async function design(page) {
    await page.getByText('View ▾').click();
    await page.getByRole('menu', { name: 'View' }).getByRole('button', { name: 'Design this page…' }).click();
}
async function designer() {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(8000);
    await page.goto(base);
    await page.locator('[data-panel="employee-list"] tbody tr').first().waitFor();
    await design(page);
    await page.getByRole('toolbar', { name: 'Page designer' }).waitFor();
    return page;
}
const bar = page => page.getByRole('toolbar', { name: 'Page designer' });
const said = (page, text) => bar(page).getByRole('status').filter({ hasText: text }).waitFor();
const at = (page, cell) => page.locator(`[data-cell="${cell}"]`).first();
const panelIn = async (page, cell) => at(page, cell).getAttribute('data-panel');
const opts = page => page.getByRole('complementary', { name: 'Cell options' });

test('split, put a panel in, add, remove, a refused change, undo and redo', async () => {
    const page = await designer();
    await at(page, 'skills').click();
    await opts(page).getByText('Skills', { exact: true }).waitFor();
    await opts(page).getByRole('button', { name: '⬌ Side by side' }).click();
    await said(page, 'Split into 2, side by side');
    assert.equal(await page.locator('.empty-cell').count(), 1);

    // the assignments moved into the empty container: their old cell goes
    await page.locator('.empty-cell').getByLabel('Put a panel').selectOption('assignment-summary');
    await said(page, 'put in the empty container');
    assert.equal(await page.locator('.empty-cell').count(), 0);
    const row = await page.locator('[data-cell="skills"] > .group.row, .group.row:has([data-panel="assignment-summary"])').count();
    assert.ok(row > 0, 'skills and assignments side by side');

    // the root removed: refused, with the reason
    await at(page, 'employee-list').click();
    await opts(page).getByRole('button', { name: '↖ The group around it' }).click();
    await opts(page).getByRole('button', { name: 'Remove' }).click();
    await said(page, 'Not done: the root is not removed');

    // a panel removed, then added again from + Add panel
    await at(page, 'employee-list').click();
    await opts(page).getByRole('button', { name: 'Remove' }).click();
    await said(page, 'Removed');
    assert.equal(await page.locator('[data-panel="employee-list"]').count(), 0);
    await bar(page).getByLabel('Add panel').selectOption('employee-list');
    await said(page, 'Employee list added');
    assert.equal(await page.locator('[data-panel="employee-list"]').count(), 1);

    // undo twice: the list back where it was; redo once: removed again
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    assert.equal(await panelIn(page, 'employee-list'), 'employee-list');
    await page.keyboard.press('Control+y');
    assert.equal(await page.locator('[data-panel="employee-list"]').count(), 0);
    await bar(page).getByRole('button', { name: 'Discard' }).click();
    assert.equal(await page.getByRole('toolbar', { name: 'Page designer' }).count(), 0);
    assert.equal(await panelIn(page, 'employee-list'), 'employee-list', 'discarded: the page as it was');
    await page.close();
});

test('a title dropped on another swaps them; on an edge, placed there; saved for everyone; back to the original', async () => {
    const page = await designer();
    await at(page, 'skills').locator('h2').dragTo(at(page, 'employee-list').locator('h2'));
    await said(page, 'changed places');
    assert.equal(await panelIn(page, 'employee-list'), 'skills');

    // the assignments dropped on the right edge of the detail: beside it
    await page.locator('[data-panel="assignment-summary"] h2').dragTo(page.locator('[data-panel="employee-detail"] [data-dock="right"]'), { force: true });
    await said(page, 'Assignment summary placed to the right');
    const detail = await page.locator('[data-panel="employee-detail"]').boundingBox(), asg = await page.locator('[data-panel="assignment-summary"]').boundingBox();
    assert.ok(asg.x > detail.x + detail.width - 2 && Math.abs(asg.y - detail.y) < 4, 'beside it, at the same height');

    await bar(page).getByRole('button', { name: 'Save for everyone' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved for everyone' }).waitFor();
    assert.ok(fs.existsSync(path.join(savedDir, 'employee-directory.page.json')));

    // another person, another browser: the saved layout
    const other = await (await browser.newContext()).newPage();
    await other.goto(base);
    await other.locator('[data-panel="skills"]').first().waitFor();
    assert.equal(await other.locator('[data-cell="employee-list"]').getAttribute('data-panel'), 'skills');
    await other.close();

    await design(page);
    await bar(page).getByRole('button', { name: 'Back to the original' }).click();
    await page.getByRole('status').filter({ hasText: 'Back to the original' }).waitFor();
    assert.equal(await panelIn(page, 'employee-list'), 'employee-list');
    assert.ok(!fs.existsSync(path.join(savedDir, 'employee-directory.page.json')));
    await page.close();
});

test('a boundary dragged while designing: one undo puts it back', async () => {
    const page = await designer();
    const w = async () => (await page.locator('[data-panel="employee-list"]').boundingBox()).width;
    const before = await w();
    const b = await page.locator('[data-boundary="root:0"]').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 40); await page.mouse.down();
    await page.mouse.move(b.x + 100, b.y + 40, { steps: 8 }); await page.mouse.up();
    assert.ok(await w() > before + 80);
    await page.keyboard.press('Control+z');
    assert.ok(Math.abs(await w() - before) < 2);
    await page.close();
});

test('the options of a cell: Move… then a click where it goes; arrangement, order, size, controls', async () => {
    const page = await designer();
    // moved by a click: Move…, then the target's button
    await at(page, 'assignment-summary').click();
    await opts(page).getByRole('button', { name: 'Move…' }).click();
    await bar(page).getByText('click where it goes').waitFor();
    await page.getByRole('group', { name: 'Move Assignment summary to Employee list' }).getByRole('button', { name: '↓ Below' }).click();
    await said(page, 'Assignment summary placed below Employee list');
    const list = await page.locator('[data-panel="employee-list"]').boundingBox(), asg = await page.locator('[data-panel="assignment-summary"]').boundingBox();
    assert.ok(asg.y > list.y + list.height - 2 && Math.abs(asg.x - list.x) < 4, 'below the list');
    await page.keyboard.press('Control+z');

    // the right-hand group arranged as tabs, then back; the detail moved down in it
    await at(page, 'employee-detail').click();
    await opts(page).getByRole('button', { name: '↖ The group around it' }).click();
    await opts(page).getByLabel('Arrangement').selectOption('tabs');
    await said(page, 'Arranged: tabs');
    assert.equal(await page.locator('[data-cell="right"] [role=tab]').count(), 3);
    await opts(page).getByLabel('Arrangement').selectOption('vertical');
    await at(page, 'employee-detail').click();
    await opts(page).getByRole('button', { name: '↓ Down' }).click();
    await said(page, 'Moved later');
    assert.ok((await at(page, 'skills').boundingBox()).y < (await at(page, 'employee-detail').boundingBox()).y);

    // the list's share of the width; people may not resize it; its Close control off
    await at(page, 'employee-list').click();
    await opts(page).getByLabel('Share').fill('30');
    await opts(page).getByLabel('Share').press('Enter');
    await said(page, '30 % of the room');
    await opts(page).getByLabel('People may resize it').uncheck();
    await opts(page).getByLabel('Close', { exact: true }).uncheck();
    await said(page, 'Close off');
    await bar(page).getByRole('button', { name: 'Save for everyone' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved for everyone' }).waitFor();
    // the live page: the list 30 %, no boundary beside it, no Close on it, a Close on the others
    const w = (await at(page, 'employee-list').boundingBox()).width;
    assert.ok(Math.abs(w / 1240 - 0.3) < 0.03, `30 % wide: ${w}`);
    assert.equal(await page.locator('[data-boundary="root:0"]').count(), 0);
    const items = async name => { await page.locator(`section[data-panel="${name}"] summary`).first().click(); const t = await page.locator(`section[data-panel="${name}"] [role=menuitem]`).allInnerTexts(); await page.keyboard.press('Escape'); return t; };
    assert.ok(!(await items('employee-list')).includes('Close'), 'no Close on the list');
    assert.ok((await items('skills')).includes('Close'), 'Close on the others');
    await design(page);
    await bar(page).getByRole('button', { name: 'Back to the original' }).click();
    await page.getByRole('status').filter({ hasText: 'Back to the original' }).waitFor();
    await page.close();
});

test('a layout with tabs and panels together: the open tab on the address, kept by a link; one title bar for the panels together', async () => {
    const put = layout => fetch(base + 'pages-api/employee-directory', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout }) }).then(r => r.json());
    const r = await put({ id: 'root', group: { orientation: 'horizontal', sizes: [40, 60], cells: [
        { id: 'left', group: { orientation: 'vertical', together: true, sizes: ['auto', 'auto'], cells: [{ id: 'employee-list', panel: 'employee-list' }, { id: 'skills', panel: 'skills' }] } },
        { id: 'right', group: { orientation: 'horizontal', presentation: 'tabs', cells: [{ id: 'employee-detail', panel: 'employee-detail' }, { id: 'assignment-summary', panel: 'assignment-summary' }] } }] } });
    assert.equal(r.saved, true, JSON.stringify(r));
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(base + '?employee=e2');
    await page.locator('[data-panel="employee-list"] tbody tr').first().waitFor();
    // together: one bar, the two titles joined, neither panel its own bar
    const left = page.locator('section[data-key="left"]');
    assert.equal(await left.locator('h2 .t').first().evaluate(e => e.firstChild.textContent), 'Employee list · Skills');
    assert.equal(await left.locator('h2').count(), 1);
    // tabs: the first open; the other chosen: on the address, with the employee kept
    assert.equal(await page.locator('[data-panel="employee-detail"]').count(), 1);
    await page.getByRole('tab', { name: 'Assignment summary' }).click();
    assert.equal(await page.locator('[data-panel="assignment-summary"]').count(), 1);
    assert.match(page.url(), /employee=e2/);
    assert.match(page.url(), /tab\.right=assignment-summary/);
    // choosing another employee keeps the tab; a link to the address opens it there
    await page.locator('[data-panel="employee-list"]').getByText('Riley Chen').click();
    assert.match(page.url(), /tab\.right=assignment-summary/);
    const url = page.url();
    const other = await browser.newPage();
    await other.goto(url);
    await other.locator('[data-panel="assignment-summary"]').waitFor();
    assert.match(await other.locator('[data-panel="assignment-summary"]').innerText(), /Globex rollout/);
    await other.close(); await page.close();
    await fetch(base + 'pages-api/employee-directory', { method: 'DELETE' });
});
