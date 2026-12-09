// A page checked before anyone opens it: the Employee Directory as written, then with one thing wrong at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPage } from '../src/check.js';
import { model, page, data } from './helpers.mjs';

test('the Employee Directory is right: its layout, its panels against the model, its bindings against the page data', () => {
    assert.deepEqual(checkPage(page(), model(), data()), []);
});

test('a property the entity does not have, an operation no entity has, an entity not in the model', () => {
    const p = page();
    p.panels['employee-list'].select.push({ field: 'salary', property: 'Salary' });
    p.panels['employee-detail'].operations.push('employee.promote');
    p.panels.skills.entity = 'competency';
    assert.deepEqual(checkPage(p, model()), [
        'employee-list: employee has no property Salary',
        'employee-detail: no operation employee.promote',
        'skills: no entity competency',
    ]);
});

test('a binding to a choice the page does not have; a list choosing one', () => {
    const p = page();
    p.panels['assignment-summary'].where = { projectName: '{project.name}' };
    p.panels['employee-list'].chooses = 'person';
    assert.deepEqual(checkPage(p, model()), [
        'employee-list: chooses person, not in the page\'s context',
        'assignment-summary: {project.name} names project, not in the page\'s context',
    ]);
});

test('the layout by its rules (docs/layout.md §2): a panel twice, a group of one, a cell with no panel the page has; a panel left out is no problem', () => {
    const p = page(), right = p.layout.group.cells[1].group;
    right.cells[2] = { id: 'again', panel: 'skills' };                 // skills twice, assignment-summary not placed
    p.layout.group.cells.push({ id: 'lone', group: { orientation: 'vertical', sizes: ['auto'], cells: [{ id: 'tl', panel: 'timeline' }] } });
    p.layout.group.sizes.push(10);
    assert.deepEqual(checkPage(p, model()), [
        'skills is on the page twice',
        'lone: its group has fewer than two cells',
        'layout: no panel timeline',
    ]);
});

test('against the page data: a list the data has not, a field its rows have not', () => {
    const p = page(), d = data();
    delete d.assignments;
    p.panels['employee-list'].select[0].field = 'fullName';
    assert.deepEqual(checkPage(p, model(), d), [
        'employee-list: the page data\'s employees has no fullName',
        'assignment-summary: the page data has no assignments',
    ]);
});
