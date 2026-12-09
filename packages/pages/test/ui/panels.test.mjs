// What people change on the Employee Directory, in a browser (docs/panels.md): a new employee with a skill and an
// assignment under them, saved at once; a removal taken back; what a role may not change; and a panel made in the
// panel editor from choices only, drawn live, a problem shown, saved for everyone.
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
const base = 'http://localhost:5184/';
test.before(async () => {
    server = await createServer({ configFile: new URL('../../vite.config.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), server: { port: 5184 }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); fs.rmSync(savedDir, { recursive: true, force: true }); });

async function open(address = '') {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(8000);
    await page.goto(base + address, { timeout: 60000 });
    await page.locator('[data-panel="employee-list"] tbody tr').first().waitFor();
    await page.evaluate(() => localStorage.clear());
    return page;
}
const panel = (page, name) => page.locator(`[data-panel="${name}"]`).first();
const changes = page => page.getByRole('group', { name: 'Unsaved changes' });

test('a new employee, a skill and an assignment under them: drawn at once, one Save, the parent first', async () => {
    const page = await open();
    await page.getByRole('button', { name: '+ Add employee' }).click();
    const detail = panel(page, 'employee-detail');
    assert.match(await detail.innerText(), /New employee/);
    await detail.getByLabel('Full Name').fill('Sam Rivera');
    await detail.getByLabel('Work Email').fill('sam@example.test');
    assert.deepEqual(await detail.getByRole('combobox', { name: 'Department' }).locator('option').allInnerTexts(), ['— choose —', 'People Operations', 'Engineering', 'Delivery', 'Finance']);
    await detail.getByRole('combobox', { name: 'Department' }).selectOption('Finance');
    await detail.getByRole('combobox', { name: 'Position' }).selectOption('Financial Analyst');
    await panel(page, 'skills').getByLabel('New skill').fill('Go');
    await panel(page, 'skills').getByRole('button', { name: '+ Add' }).click();
    await page.getByRole('button', { name: '+ Add assignment' }).click();
    await panel(page, 'assignment-summary').getByRole('combobox', { name: 'Project' }).selectOption('Northwind HR portal');
    await panel(page, 'assignment-summary').getByRole('spinbutton', { name: 'Allocation Percent' }).fill('50');
    assert.equal(await changes(page).locator('summary').innerText(), '2 unsaved changes');
    await changes(page).getByRole('button', { name: 'Save' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved: 2 changes' }).waitFor();
    assert.match(page.url(), /\?employee=e\d+$/, 'the new one chosen, by the id it was given');
    assert.match(await panel(page, 'employee-list').locator('tr[aria-selected="true"]').innerText(), /Sam Rivera.*Finance.*Financial Analyst/s);
    assert.deepEqual(await panel(page, 'skills').locator('tbody td:first-child').allInnerTexts(), ['Go']);
    assert.match(await panel(page, 'assignment-summary').locator('tbody tr').innerText(), /Northwind HR portal\t50/);
    await page.close();
});

test('a skill taken away and kept again; another taken away and saved; Discard', async () => {
    const page = await open('?employee=e2');
    const skills = panel(page, 'skills');
    await skills.getByRole('button', { name: 'Remove TypeScript' }).click();
    assert.deepEqual(await skills.locator('tbody td:first-child').allInnerTexts(), ['Security Training']);
    await changes(page).getByRole('button', { name: 'Discard' }).click();
    assert.deepEqual(await skills.locator('tbody td:first-child').allInnerTexts(), ['TypeScript', 'Security Training']);
    assert.equal(await changes(page).count(), 0);
    await skills.getByRole('button', { name: 'Remove TypeScript' }).click();
    await changes(page).getByRole('button', { name: 'Save' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved: 1 change' }).waitFor();
    assert.deepEqual(await skills.locator('tbody td:first-child').allInnerTexts(), ['Security Training'], 'saved: read again');
    assert.equal(await changes(page).count(), 0);
    await page.close();
});

test('acting as a staffing manager: the employee read only, with the reason; an assignment may still be proposed', async () => {
    const page = await open('?employee=e2');
    await page.getByLabel('Acting as').selectOption('staffing-manager');
    const detail = panel(page, 'employee-detail');
    await detail.getByRole('note').waitFor();
    assert.match(await detail.getByRole('note').innerText(), /Read only: employee\.update is not for your roles \(staffing-manager\)/);
    assert.equal(await detail.getByRole('textbox').count(), 0);
    assert.equal(await page.getByRole('button', { name: '+ Add employee' }).count(), 0);
    assert.equal(await panel(page, 'skills').getByRole('button', { name: /Remove/ }).count(), 0);
    assert.equal(await page.getByRole('button', { name: '+ Add assignment' }).count(), 1);
    await page.close();
});

test('the panel editor: a new panel made by choosing, drawn live; a problem shown and the panel kept as it was; saved for everyone', async () => {
    const page = await open('?employee=e2');
    await page.getByText('View ▾').click();
    await page.getByRole('menu', { name: 'View' }).getByRole('button', { name: 'Design this page…' }).click();
    await page.getByRole('button', { name: '+ New panel' }).click();
    const ed = page.getByRole('complementary', { name: 'Panel editor' });
    await ed.getByLabel('Title').fill('Allocations');
    await ed.getByLabel('Entity').selectOption('assignment');
    await ed.getByLabel('From').selectOption('assignments');
    await ed.getByLabel('Add a field').selectOption('Project');
    await ed.getByLabel('Add a field').selectOption('Allocation Percent');
    assert.equal(await ed.getByLabel('Field 2 data').inputValue(), 'allocationPercent', 'the data field found from the property');
    await ed.getByRole('button', { name: '+ Condition' }).click();
    await ed.getByLabel('Condition 1 field').selectOption('employeeName');
    await ed.getByLabel('Condition 1 value').selectOption('{employee.preferredName}');
    assert.deepEqual(await panel(page, 'panel-1').locator('tbody tr').allInnerTexts(), ['Northwind HR portal\t60', 'Contoso onboarding\t40']);
    await ed.getByLabel('Field 2 editable').check();
    assert.match(await ed.getByLabel('Problems').innerText(), /allocationPercent is to be edited, but the panel names no operation to update with/);
    await ed.getByLabel('Field 2 editable').uncheck();
    await ed.getByLabel('Adding with').selectOption('assignment.propose');
    assert.match(await ed.innerText(), /No problems/i);
    await page.getByRole('button', { name: 'Save for everyone' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved for everyone' }).waitFor();
    assert.match(await panel(page, 'panel-1').innerText(), /ALLOCATIONS|Allocations/);
    const saved = JSON.parse(fs.readFileSync(path.join(savedDir, 'employee-directory.page.json'), 'utf8'));
    assert.deepEqual(saved.panels['panel-1'], { title: 'Allocations', type: 'List', entity: 'assignment', from: 'assignments',
        select: [{ field: 'projectName', property: 'Project' }, { field: 'allocationPercent', property: 'Allocation Percent' }],
        where: { employeeName: '{employee.preferredName}' }, add: 'assignment.propose' });
    await page.close();
});

test('the panel editor follows the panel clicked, or the one picked in its header', async () => {
    const page = await open('?employee=e2');
    await page.getByText('View ▾').click();
    await page.getByRole('menu', { name: 'View' }).getByRole('button', { name: 'Design this page…' }).click();
    await page.locator('section.designing[data-panel="skills"]').click();
    await page.getByRole('button', { name: 'Edit the panel…' }).click();
    const ed = page.getByRole('complementary', { name: 'Panel editor' });
    assert.equal(await ed.getByLabel('Panel to edit').inputValue(), 'skills');
    await page.locator('section.designing[data-panel="employee-detail"]').click();
    assert.equal(await ed.getByLabel('Panel to edit').inputValue(), 'employee-detail');
    assert.equal(await ed.getByLabel('Shows').inputValue(), 'Detail');
    await ed.getByLabel('Panel to edit').selectOption('assignment-summary');
    assert.equal(await ed.getByLabel('Field 1 property').inputValue(), 'Project');
    assert.equal(await page.locator('section.designing.selected').getAttribute('data-panel'), 'assignment-summary', 'its cell selected too');
    await page.close();
});

test('a list wider than its panel scrolls sideways', async () => {
    const page = await open();
    await page.request.delete(base + 'pages-api/employee-directory');      // the page as written (a test above saved one)
    await page.reload(); await panel(page, 'employee-list').locator('tbody tr').first().waitFor();
    const box = panel(page, 'employee-list').locator('.table-scroll');
    const b = await page.locator('[data-boundary="root:0"]').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 40); await page.mouse.down();
    await page.mouse.move(b.x - 260, b.y + 40, { steps: 6 }); await page.mouse.up();
    const [scroll, client] = await box.evaluate(x => [x.scrollWidth, x.clientWidth]);
    assert.ok(scroll > client, `it scrolls: ${scroll} > ${client}`);
    const panelRight = (await panel(page, 'employee-list').boundingBox()), tableBox = await box.boundingBox();
    assert.ok(tableBox.x + tableBox.width <= panelRight.x + panelRight.width + 1, 'kept inside its panel');
    await page.close();
});
