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
import { Extensions } from './extensions.js';

/** The control for an entity's property: { control, values?, entity? }: the model's, unless an application registered
 *  a default control that accepts it (extensions.js); a page may still name another (the orchestrator). */
export function controlFor(property, entity) {
    const c = modelControl(property, entity);
    const own = Extensions.shared.defaultControl(property, c.control);
    return own ? { ...c, control: own } : c;
}
function modelControl(property, entity) {
    if (property.kind === 'relationship') return { control: 'link', entity: property.entity };
    // A property the model gives its values (an enum): a choice of them, drawn as a badge. With the design's names for
    // them (valueNames: a code and what people call it), each choice is { value, label }: the name shown, the value kept.
    if (property.values?.length) return { control: 'badge', values: property.values,
        ...(property.valueNames ? { choices: property.values.map(v => ({ value: v, label: property.valueNames[v] ?? v })) } : {}) };
    const control = ROLE[property.role] ?? 'text';
    return control === 'badge' && entity?.statuses?.length && /status/i.test(property.name)
        ? { control, values: entity.statuses } : { control };
}
