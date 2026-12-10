// The use case guide's logic ("How do I…", react/UseCaseGuide.jsx): which use cases are the person's, and where each
// step of one leads in the application. No React, so the tests use it. A use case is as the runtime serves it
// (GET /use-cases: the requirements' use cases, parsed): { name, title, goal, actors, flow, flowSteps, operations,
// alternatives, outcome }. Its Flow is prose: a step's own operations when the use case lists them under it,
// else the invoked operations its words name (a verb, an entity), as the Workbench's walkthrough does.

const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Whether a use case is for one of these roles: an actor named as the role is (People Manager = peopleManager). */
export function isFor(useCase, roles) {
    const mine = new Set(roles.map(norm));
    return (useCase.actors ?? []).some(a => mine.has(norm(String(a).replace(/\(.*\)$/, '').split(/[—–-]/)[0])));
}

// The page catalog's function for an operation (PageCatalog: get view, list list, create create, update edit, delete delete).
const FUNCTION = { create: 'create', read: 'list', list: 'list', get: 'view', view: 'view', update: 'edit', edit: 'edit', delete: 'delete', remove: 'delete' };
const VERBS = {
    create: /\b(creat|record|add|register|new|propos|enter)\w*/i,
    edit: /\b(updat|edit|correct|chang|revis|maintain)\w*/i,
    delete: /\b(delet|remov)\w*/i,
    view: /\b(view|show|see|review|open|select|choos|find|look)\w*/i,
};
const functionOf = operation => FUNCTION[norm(operation)] ?? String(operation).replace(/^\w/, c => c.toLowerCase()).replace(/\s+(\w)/g, (_, c) => c.toUpperCase());

/** The invoked operations, flattened: [{ entity, operation, function }]. */
export function operationsOf(useCase) {
    return (useCase.operations ?? []).flatMap(o => [].concat(o.operations ?? o.operation ?? []).map(op => ({ entity: o.entity ?? o.entityName, operation: op, function: functionOf(op) })))
        .filter(o => o.entity);
}

/**
 * Each step: { n, text, links: [{ entity, function, label }] }. Its own operations when it lists them; else, of the
 * invoked operations, those whose entity the step names, the one its verb names (a transition by its own name), else
 * the entity's list.
 */
export function stepsOf(useCase, entityTitles = {}) {
    const ops = operationsOf(useCase);
    // An entity named in the text: its words in order, each maybe possessive ("the employee's skill" names EmployeeSkill).
    const wordsOf = n => String(n).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const named = (entity, text) => [entity, entityTitles[entity]].filter(Boolean)
        .some(n => new RegExp(`\\b${wordsOf(n).join("(?:'s)?\\s*")}`, 'i').test(text));
    const steps = useCase.flowSteps?.length ? useCase.flowSteps : (useCase.flow ?? []).map((text, i) => ({ n: i + 1, text, operations: [] }));
    return steps.map(s => {
        const own = (s.operations ?? []).flatMap(o => [].concat(o.operations ?? o.operation ?? []).map(op => ({ entity: o.entity ?? o.entityName, function: functionOf(op) })));
        let links = own;
        if (!links.length) {
            let entities = [...new Set(ops.map(o => o.entity))].filter(e => named(e, s.text));
            // a compound entity named (Employee skill) stands for its parts' words (Employee, Skill): those aren't named too
            entities = entities.filter(e => !entities.some(o => o !== e && wordsOf(o).length > wordsOf(e).length && wordsOf(e).every(w => wordsOf(o).includes(w))));
            for (const entity of entities) {
                const mine = ops.filter(o => o.entity === entity);
                const transition = mine.find(o => !Object.values(FUNCTION).includes(o.function) && new RegExp(`\\b${o.operation}`, 'i').test(s.text));
                if (transition) { links.push({ entity, function: transition.function }); continue; }
                // each verb the step says that the entity's operations allow ("adds, updates, or removes")
                const verbs = Object.keys(VERBS).filter(f => VERBS[f].test(s.text) && mine.some(o => o.function === f || (f === 'view' && o.function === 'list')));
                for (const f of verbs.length ? verbs : ['list']) links.push({ entity, function: f === 'view' ? 'list' : f });
            }
        }
        const seen = new Set();
        links = links.filter(l => l.entity && !seen.has(`${l.entity}:${l.function}`) && seen.add(`${l.entity}:${l.function}`))
            .map(l => ({ ...l, label: `${LABEL[l.function] ?? l.function.replace(/([A-Z])/g, ' $1').toLowerCase()} ${entityTitles[l.entity] ?? l.entity}`.replace(/^\w/, c => c.toUpperCase()) }));
        return { n: s.n, text: s.text, wait: !!s.wait, links };
    });
}
const LABEL = { list: 'open', view: 'open', create: 'new', edit: 'edit', delete: 'delete' };

// The use case being followed (the trail): which one, its steps and where the person is, kept in this browser tab
// so it stays on every page while they work (react/UseCaseGuide.jsx: UseCaseTrail). Changes are announced on
// window ('mde-use-case-trail'), so the trail redraws wherever it is.
const TRAIL = 'mde.pages.use-case-trail';
const announce = () => { try { dispatchEvent(new Event('mde-use-case-trail')); } catch { /* not in a browser */ } };

/** The trail followed now: { title, steps: [{ n, text, links }], current }, or null. */
export function trail() {
    try { return JSON.parse(sessionStorage.getItem(TRAIL) ?? 'null'); } catch { return null; }
}
/** Follow a use case from step n (its steps as stepsOf gives them). */
export function follow(useCase, steps, n) {
    try { sessionStorage.setItem(TRAIL, JSON.stringify({ title: useCase.title ?? useCase.name, steps, current: n })); } catch { /* not kept */ }
    announce();
}
/** The person is at step n. */
export function at(n) {
    const t = trail();
    if (!t) return;
    try { sessionStorage.setItem(TRAIL, JSON.stringify({ ...t, current: n })); } catch { /* not kept */ }
    announce();
}
/** Stop following it. */
export function stop() {
    try { sessionStorage.removeItem(TRAIL); } catch { /* nothing kept */ }
    announce();
}
