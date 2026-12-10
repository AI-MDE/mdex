// The use case guide's logic ("How do I…"): a person's use cases, and where each step leads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isFor, stepsOf } from '../src/useCases.js';

const uc = {
    title: 'Maintain employee profile', actors: ['People Manager'],
    flow: [
        'The People Manager records a new employee or selects an existing employee.',
        'The system shows the employee\'s current identity and skill profile.',
        'The People Manager updates employee details and the system stores the corrected profile.',
        'The People Manager adds or removes the employee\'s skill profile entries.',
        'When employment ends, the People Manager deactivates the employee.',
    ],
    operations: [
        { entity: 'Employee', operation: 'Create' }, { entity: 'Employee', operation: 'Read' }, { entity: 'Employee', operation: 'Update' },
        { entity: 'Employee', operation: 'Deactivate' }, { entity: 'EmployeeSkill', operation: 'Create' }, { entity: 'EmployeeSkill', operation: 'Delete' },
    ],
};

test('a use case is for a role its actors name, however the role is written', () => {
    assert.ok(isFor(uc, ['peopleManager']));
    assert.ok(!isFor(uc, ['projectManager']));
});

test('each step links to the page doing what it says: a create, an edit, a transition by its name, a part', () => {
    const steps = stepsOf(uc, { Employee: 'Employee', EmployeeSkill: 'Employee skill' });
    const fns = s => s.links.map(l => `${l.entity}:${l.function}`);
    assert.deepEqual(fns(steps[0]), ['Employee:create', 'Employee:list'], 'records a new one, or selects one');
    assert.deepEqual(fns(steps[2]), ['Employee:edit']);
    assert.deepEqual(fns(steps[4]), ['Employee:deactivate']);
    assert.deepEqual(fns(steps[3]), ['EmployeeSkill:create', 'EmployeeSkill:delete'], "the part, named possessively (the employee's skill), not Employee");
    assert.equal(steps[0].links[0].label, 'New Employee');
});

test('a step that lists its own operations links to exactly those', () => {
    const [s] = stepsOf({ ...uc, flowSteps: [{ n: 1, text: 'Anything at all.', operations: [{ entity: 'Employee', operation: 'Update' }] }] }, {});
    assert.deepEqual(s.links.map(l => l.function), ['edit']);
});
