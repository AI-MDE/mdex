// What a generic panel draws for a property, from its role in the model (never from the page): a page names properties,
// the model says what they are. Two spellings of a role are read as one (the specs use both, see README).
const ROLE = {
    'display-label': 'title',
    'governed-value': 'badge', status: 'badge',
    schedule: 'date', lifecycle: 'date',
    quantity: 'number', summary: 'number',
    contact: 'contact',
    flag: 'checkbox',
};
/** The control for an entity's property: { control, values?, entity? }. */
export function controlFor(property, entity) {
    if (property.kind === 'relationship') return { control: 'link', entity: property.entity };
    // A property the model gives its values (an enum): a choice of them, drawn as a badge.
    if (property.values?.length) return { control: 'badge', values: property.values };
    const control = ROLE[property.role] ?? 'text';
    return control === 'badge' && entity?.statuses?.length && /status/i.test(property.name)
        ? { control, values: entity.statuses } : { control };
}
