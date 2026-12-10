// The Employee Directory drawn by the framework, in a browser: the page JSON, the HR demo's model, the sample's data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

let server, browser, base;
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5182 }, logLevel: 'error' });
    await server.listen();
    base = 'http://localhost:5182/';
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

const open = async (address = '') => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(base + address);
    await page.locator('section[data-panel="employee-list"] tbody tr').first().waitFor();
    return page;
};
const panel = (page, name) => page.locator(`section[data-panel="${name}"]`);
const texts = loc => loc.allInnerTexts();

test('opened: every employee listed, the first chosen and shown, its skills and assignments; the blocks where the page puts them', async () => {
    const page = await open();
    assert.equal(await panel(page, 'employee-list').locator('tbody tr').count(), 3);
    assert.match(page.url(), /\?employee=e1$/);
    assert.match(await panel(page, 'employee-detail').innerText(), /Avery Stone/);
    assert.deepEqual(await texts(panel(page, 'skills').locator('tbody td:first-child')), ['Hiring']);
    assert.match(await panel(page, 'assignment-summary').innerText(), /None\./);
    // the whole layout: the list on the left, the three on the right one under another, none over another
    const box = {};
    for (const n of ['employee-list', 'employee-detail', 'skills', 'assignment-summary']) box[n] = await panel(page, n).boundingBox();
    const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const names = Object.keys(box);
    for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) assert.ok(!over(box[a], box[b]), `${a} over ${b}`);
    assert.ok(box['employee-list'].x + box['employee-list'].width <= box['employee-detail'].x);
    assert.ok(box['employee-detail'].y < box.skills.y && box.skills.y < box['assignment-summary'].y);
    await page.screenshot({ path: process.env.SHOT ?? 'test/ui/employee-directory.png' });
    await page.close();
});

test('a row chosen: its detail, skills and assignments, the address; back goes to the one before', async () => {
    const page = await open();
    await panel(page, 'employee-list').getByText('Jordan Lee').click();
    assert.match(page.url(), /\?employee=e2$/);
    assert.equal(await panel(page, 'employee-detail').getByLabel('Work Email').inputValue(), 'jordan.lee@example.test');
    assert.deepEqual(await texts(panel(page, 'skills').locator('tbody td:first-child')), ['TypeScript', 'Security Training']);
    assert.equal(await panel(page, 'assignment-summary').locator('tbody tr').count(), 2);
    assert.equal(await panel(page, 'employee-list').locator('tr[aria-selected="true"]').innerText().then(t => t.split('\t')[0]), 'Jordan Lee');
    await page.goBack();
    await page.waitForURL(/\?employee=e1$/);
    assert.match(await panel(page, 'employee-detail').innerText(), /Avery Stone/);
    await page.close();
});

test('opened by its address: that employee', async () => {
    const page = await open('?employee=e3');
    assert.match(await panel(page, 'employee-detail').innerText(), /Riley Chen/);
    assert.match(await panel(page, 'assignment-summary').innerText(), /Globex rollout/);
    await page.close();
});

test('search: name, email, department or skill; nothing found says so', async () => {
    const page = await open();
    const search = panel(page, 'employee-list').getByRole('searchbox');
    await search.fill('security');
    assert.deepEqual((await texts(panel(page, 'employee-list').locator('tbody tr'))).map(t => t.split('\t')[0]), ['Jordan Lee']);
    await search.fill('zzz');
    assert.match(await panel(page, 'employee-list').innerText(), /Nothing matches “zzz”/);
    await page.close();
});

test('an edit saved, a status changed: the page read again, the list and detail show it; an action the source refuses says why', async () => {
    const page = await open('?employee=e2');
    const detail = panel(page, 'employee-detail');
    const changes = page.getByRole('group', { name: 'Unsaved changes' });
    assert.equal(await changes.count(), 0);
    await detail.getByLabel('Full Name').fill('Jordan M. Lee');
    assert.match(await panel(page, 'employee-list').innerText(), /Jordan M\. Lee/, 'drawn in the list before it is saved');
    await changes.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved: 1 change' }).waitFor();
    assert.equal(await changes.count(), 0);
    await detail.getByLabel('New status').selectOption('on-leave');
    await detail.getByRole('button', { name: 'Apply' }).click();
    await page.getByRole('status').filter({ hasText: 'Status: on-leave' }).waitFor();
    assert.equal(await panel(page, 'employee-list').locator('tr[aria-selected="true"] mark').innerText(), 'on-leave');
    // Transfer asks for a department and a position (its inputs): checked before it is sent, then done
    await detail.getByRole('button', { name: 'Transfer…' }).click();
    const form = detail.getByRole('dialog', { name: 'Transfer' });
    assert.equal(await form.getByRole('combobox', { name: 'Department' }).inputValue(), 'Engineering', 'filled from the record');
    await form.getByRole('combobox', { name: 'Department' }).selectOption('');
    await form.getByRole('button', { name: 'Transfer' }).click();
    assert.deepEqual(await form.getByRole('alert').locator('li').allInnerTexts(), ['Department is required']);
    await form.getByRole('combobox', { name: 'Department' }).selectOption('Finance');
    await form.getByRole('combobox', { name: 'Position' }).selectOption('Financial Analyst');
    await form.getByRole('button', { name: 'Transfer' }).click();
    await page.getByRole('status').filter({ hasText: 'Transfer: done' }).waitFor();
    assert.equal(await form.count(), 0, 'closed when done');
    assert.match(await panel(page, 'employee-list').locator('tr[aria-selected="true"]').innerText(), /Finance/);
    assert.match(page.url(), /\?employee=e2$/);
    await page.close();
});

test('a person\'s own layout: the boundary dragged, two panels swapped by their title bars; kept after a reload; Reset layout', async () => {
    const page = await open();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    const width = async () => (await panel(page, 'employee-list').boundingBox()).width;
    const before = await width();
    const b = await page.locator('[data-boundary="root:0"]').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 40);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + 40, { steps: 6 });
    await page.mouse.move(b.x + 120, b.y + 40, { steps: 6 });
    await page.mouse.up();
    const wider = await width();
    assert.ok(Math.abs(wider - before - 120) < 8, `the list ${before} → ${wider}: 120 wider`);

    await panel(page, 'skills').locator('h2').dragTo(panel(page, 'employee-list').locator('h2'));
    assert.equal(await page.locator('[data-cell="employee-list"]').getAttribute('data-panel'), 'skills');
    assert.equal(await page.locator('[data-cell="skills"]').getAttribute('data-panel'), 'employee-list');

    await page.reload();
    await page.locator('[data-panel="employee-list"] tbody tr').first().waitFor();
    assert.equal(await page.locator('[data-cell="employee-list"]').getAttribute('data-panel'), 'skills', 'the swap kept');
    assert.ok(Math.abs((await page.locator('[data-cell="employee-list"]').boundingBox()).width - wider) < 2, 'the size kept');

    await page.getByText('View ▾').click();
    await page.getByRole('menu', { name: 'View' }).getByRole('button', { name: 'Reset layout' }).click();
    assert.equal(await page.locator('[data-cell="employee-list"]').getAttribute('data-panel'), 'employee-list');
    assert.ok(Math.abs(await width() - before) < 2);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    await page.getByText('View ▾').click();
    assert.equal(await page.getByRole('menu', { name: 'View' }).getByRole('button', { name: 'Reset layout' }).isDisabled(), true);
    await page.close();
});

const fresh = async (address = '') => {
    const page = await open(address);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    return page;
};
const menu = async (page, name, item) => {
    await panel(page, name).locator('summary').first().click();
    await panel(page, name).getByRole('menuitem', { name: item }).click();
};

test('a panel: a click on its bar folds it, a double click maximizes it (Esc back); its … menu; View ▾ on and off; kept; Reset', async () => {
    const page = await fresh();
    await panel(page, 'skills').locator('h2 .t').click();
    assert.equal(await panel(page, 'skills').locator('.body').count(), 0, 'folded to its bar');
    await panel(page, 'skills').locator('h2 .t').click();
    assert.equal(await panel(page, 'skills').locator('.body').count(), 1);
    await panel(page, 'employee-detail').locator('h2 .t').dblclick();
    assert.equal(await page.locator('section.block').count(), 1, 'maximized: the one panel');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('section.block').count(), 4, 'Esc: back');
    await menu(page, 'assignment-summary', 'Close');
    assert.equal(await panel(page, 'assignment-summary').count(), 0);
    await page.reload();
    await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    assert.equal(await panel(page, 'assignment-summary').count(), 0, 'still closed after a reload');
    await page.getByText('View ▾').click();
    await page.getByRole('menu', { name: 'View' }).getByLabel('Assignment summary').check();
    assert.equal(await panel(page, 'assignment-summary').count(), 1);
    await page.getByRole('menu', { name: 'View' }).getByLabel('Skills').uncheck();
    assert.equal(await panel(page, 'skills').count(), 0);
    await page.getByRole('menu', { name: 'View' }).getByRole('button', { name: 'Reset layout' }).click();
    assert.equal(await panel(page, 'skills').count(), 1);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    await page.close();
});

test('auto-hide: a strip, a click opens it, a click elsewhere folds it; folded beside others: an upright strip, its room given', async () => {
    const page = await fresh();
    await menu(page, 'skills', 'Auto-hide');
    assert.equal(await panel(page, 'skills').getByRole('button', { name: 'Skills ›' }).count(), 1, 'a strip');
    await panel(page, 'skills').getByRole('button', { name: 'Skills ›' }).click();
    assert.equal(await panel(page, 'skills').locator('.body').count(), 1, 'open');
    await page.locator('h1').click();
    assert.equal(await panel(page, 'skills').locator('.body').count(), 0, 'folded again');
    // the list, down the side, folded: an upright strip; the right-hand panels take its width
    const before = (await panel(page, 'employee-detail').boundingBox()).width;
    await panel(page, 'employee-list').locator('h2 .t').click();
    const strip = await panel(page, 'employee-list').boundingBox();
    assert.ok(strip.width < 45, `upright strip: ${strip.width}`);
    assert.ok((await panel(page, 'employee-detail').boundingBox()).width > before + 400, 'its room given to the others');
    await panel(page, 'employee-list').getByRole('button', { name: 'Employee list ›' }).click();
    assert.ok((await panel(page, 'employee-list').boundingBox()).width > 300);
    await page.close();
});

test('a height by the bottom edge, kept; a count on a list\'s bar; its columns hidden, moved, resized, and back to the page\'s', async () => {
    const page = await fresh();
    const e = await panel(page, 'skills').locator('.edge-h').boundingBox();
    await page.mouse.move(e.x + 40, e.y + 4); await page.mouse.down(); await page.mouse.move(e.x + 40, e.y + 124, { steps: 6 }); await page.mouse.up();
    const h = (await panel(page, 'skills').boundingBox()).height;
    await page.reload(); await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    assert.ok(Math.abs((await panel(page, 'skills').boundingBox()).height - h) < 3, 'kept');
    assert.ok(h > 150, `taller: ${h}`);

    assert.equal(await panel(page, 'employee-list').locator('h2 .count').innerText(), '3');
    const heads = () => panel(page, 'employee-list').locator('th').evaluateAll(t => t.map(x => x.firstChild.textContent));
    await panel(page, 'employee-list').locator('summary').first().click();
    await panel(page, 'employee-list').getByRole('menu').getByLabel('Work Email').uncheck();
    assert.deepEqual(await heads(), ['Full Name', 'Department', 'Position', 'Employment Status']);
    await page.locator('h1').click();
    assert.equal(await panel(page, 'employee-list').getByRole('menu').isVisible(), false, 'a click elsewhere closes the menu');
    await panel(page, 'employee-list').locator('th[data-col="status"]').dragTo(panel(page, 'employee-list').locator('th[data-col="preferredName"]'));
    assert.deepEqual(await heads(), ['Employment Status', 'Full Name', 'Department', 'Position']);
    const th = await panel(page, 'employee-list').locator('th[data-col="departmentName"] .col-resize').boundingBox();
    await page.mouse.move(th.x + 3, th.y + 5); await page.mouse.down(); await page.mouse.move(th.x + 80, th.y + 5, { steps: 5 }); await page.mouse.up();
    const w = (await panel(page, 'employee-list').locator('th[data-col="departmentName"]').boundingBox()).width;
    await page.reload(); await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    assert.deepEqual(await heads(), ['Employment Status', 'Full Name', 'Department', 'Position'], 'kept');
    assert.ok(Math.abs((await panel(page, 'employee-list').locator('th[data-col="departmentName"]').boundingBox()).width - w) < 3);
    const names = () => panel(page, 'employee-list').locator('tbody td:nth-child(2)').allInnerTexts();
    assert.deepEqual((await names()).map(n => n.split(/\s/)[0]), ['Avery', 'Jordan', 'Riley'], 'resizing sorted nothing');
    await panel(page, 'employee-list').locator('th[data-col="preferredName"]').click();
    await panel(page, 'employee-list').locator('th[data-col="preferredName"]').click();
    assert.equal(await panel(page, 'employee-list').locator('th[data-col="preferredName"]').getAttribute('aria-sort'), 'descending');
    assert.deepEqual((await names()).map(n => n.split(/\s/)[0]), ['Riley', 'Jordan', 'Avery']);
    await page.reload(); await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    assert.deepEqual((await names()).map(n => n.split(/\s/)[0]), ['Riley', 'Jordan', 'Avery'], 'the sort kept');
    await panel(page, 'employee-list').locator('th[data-col="preferredName"]').click();
    assert.deepEqual((await names()).map(n => n.split(/\s/)[0]), ['Avery', 'Jordan', 'Riley'], 'a third click: as the page has it');
    await menu(page, 'employee-list', 'Default columns and widths');
    assert.deepEqual(await heads(), ['Full Name', 'Work Email', 'Department', 'Position', 'Employment Status']);
    await page.close();
});

test('⇄ for this person: the right-hand panels side by side, then stacked again', async () => {
    const page = await fresh();
    await menu(page, 'skills', 'Side by side');
    const d = await panel(page, 'employee-detail').boundingBox(), s = await panel(page, 'skills').boundingBox();
    assert.ok(Math.abs(d.y - s.y) < 3 && s.x > d.x, 'side by side');
    await page.reload(); await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    assert.ok(Math.abs((await panel(page, 'employee-detail').boundingBox()).y - (await panel(page, 'skills').boundingBox()).y) < 3, 'kept');
    await menu(page, 'skills', 'Stacked');
    assert.ok((await panel(page, 'skills').boundingBox()).y > (await panel(page, 'employee-detail').boundingBox()).y + 50);
    await page.close();
});
