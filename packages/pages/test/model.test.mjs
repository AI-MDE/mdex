// The HR demo's model, read from its specs: what the pages are checked against and drawn from.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { modelFromSpecs } from '../src/model-from-specs.js';
import { model } from './helpers.mjs';

test('an entity: its properties with kind and role, its statuses, its operations and who runs them', () => {
    const e = model().entities.employee;
    assert.deepEqual(e.properties.find(p => p.name === 'Employment Status'), { name: 'Employment Status', kind: 'attribute', role: 'governed-value' });
    assert.deepEqual(e.properties.find(p => p.name === 'Department'), { name: 'Department', kind: 'relationship', role: 'membership', entity: 'department' });
    assert.equal(e.properties.find(p => p.name === 'Skills').entity, 'skill');
    assert.deepEqual(e.statuses, ['onboarding', 'active', 'on-leave', 'inactive', 'terminated']);
    assert.ok(e.operations.find(o => o.id === 'employee.update-status').roles.includes('hr-manager'));
});

test('both ways the specs write an entity are read (Operation id, Roles permitted; a status table)', () => {
    const p = model().entities.project;
    assert.deepEqual(p.statuses, ['planned', 'active', 'on-hold', 'completed', 'cancelled']);
    assert.ok(p.operations.some(o => o.id === 'project.activate' && o.roles.length));
});

test('the sample model is the specs as they are now', { skip: !fs.existsSync('../hrdemo/specs') && 'the HR demo is not beside this folder' }, () => {
    assert.deepEqual(modelFromSpecs('../hrdemo'), model());
});
