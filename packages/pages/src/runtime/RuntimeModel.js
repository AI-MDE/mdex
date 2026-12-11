// The MDE runtime's model (GET /model, mdex packages/runtime) as the framework's model: each entity's properties
// with their kind and the role that decides their control, its statuses, its operations and the roles that may run
// them, its key, its label, and the records that belong to it or refer to it (its relationships, with their Kind).
// Pages are then checked (check.js) and drawn exactly as for any other model.
//
//   RuntimeModel.from(await (await fetch('/model')).json()) -> { source: 'mde-runtime', entities: { <Entity>: ... } }

// The role that gives a property its control (controls.js), from the runtime's attribute type.
const ROLE_OF_TYPE = { date: 'schedule', datetime: 'schedule', number: 'quantity', boolean: 'flag' };
// The runtime's read is two operations (get, list); the framework names them as reads (orchestrator.js hides reads).
const READ = { get: 'read-one', list: 'read-list' };

export class RuntimeModel {
    /** The framework's model from the runtime's: { source, entities }. */
    static from(runtime) {
        const entities = {};
        for (const [name, e] of Object.entries(runtime)) entities[name] = RuntimeModel.#entity(name, e);
        return { source: 'mde-runtime', entities };
    }

    /** An operation's id in the framework: <Entity>.<operation>, a read as read-one or read-list. */
    static operationId(entity, operation) { return `${entity}.${READ[operation] ?? operation}`; }

    static #entity(name, e) {
        const attributes = Object.entries(e.attributes ?? {});
        const display = [].concat(e.display ?? []).filter(Boolean);
        const label = display[0] ?? attributes.find(([k, a]) => k !== (e.key ?? 'id') && (a.type ?? 'string') === 'string')?.[0] ?? e.key ?? 'id';
        const properties = attributes.map(([field, a]) => {
            const p = { name: field, title: a.label ?? field, field };
            if (a.type === 'reference') Object.assign(p, { kind: 'relationship', entity: a.entity, ...(a.kind ? { relationshipKind: a.kind } : {}) });
            else Object.assign(p, { kind: 'attribute', role: field === label ? 'display-label' : field === e.stateAttribute ? 'status' : ROLE_OF_TYPE[a.type] });
            if (a.values?.length) p.values = a.values;
            if (a.values?.length && a.valueNames) p.valueNames = a.valueNames;   // the design's name for each value
            if (a.description) p.description = a.description;   // its meaning, for help (the Help add-on)
            if (a.required) p.required = true;
            // Set by the runtime, never by a person: the key, a Feature's (audit, version), a generated value.
            if (field === (e.key ?? 'id') || a.generated || a.readOnly || a.source?.type === 'feature') p.readOnly = true;
            // A system field: set by the system, never by a person, on a new record too (a key only when generated).
            if (a.generated || a.readOnly || a.source?.type === 'feature') p.system = true;
            return p;
        });
        const grants = e.authorization;
        const operations = Object.entries(e.operations ?? {}).map(([op, o]) => ({
            id: RuntimeModel.operationId(name, op), operation: op, kind: o.action,
            ...(o.title ? { title: o.title } : {}),
            // What it asks for (core 2c): the entity's attributes it takes, each drawn by its control in the operation's form
            ...(o.inputs?.length ? { inputs: o.inputs.map(a => ({ name: a, property: a, ...(e.attributes?.[a]?.required ? { required: true } : {}) })) } : {}),
            // Who may run it: the application's authorization; an entity it does not name is open to every role.
            roles: grants ? Object.keys(grants[op] ?? {}) : ['*'],
        }));
        // Nested records (the Method's `hierarchy` Feature, or a reference to its own kind): the reference to the parent.
        const parent = e.features?.hierarchy?.parent
            ?? attributes.find(([, a]) => a.type === 'reference' && a.entity === name)?.[0];
        return {
            name: e.title ?? name, plural: e.plural, key: e.key ?? 'id', label, properties,
            ...(parent && e.attributes?.[parent] ? { parent } : {}),
            ...(e.description ? { description: e.description } : {}),
            statuses: e.states?.values ?? [],
            // Its state changes: from which states, to which, by which operation (a board moves a card by them).
            ...(e.stateAttribute ? { stateField: e.stateAttribute } : {}),
            transitions: Object.values(e.transitions ?? {}).filter(t => t?.to && t.operation)
                .map(t => ({ from: [].concat(t.from ?? []), to: t.to, operation: RuntimeModel.operationId(name, t.operation) })),
            operations,
            // The records that refer to this one, by the child's reference: a composition's belong to it.
            relationships: Object.entries(e.relationships ?? {}).map(([rel, r]) => ({ name: rel, entity: r.entity, foreignKey: r.foreignKey, kind: r.kind ?? 'association' })),
        };
    }
}
