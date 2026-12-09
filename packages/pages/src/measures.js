// A dashboard's measures (the design's `measures`, Method capability-design.md: title, entity, aggregate, attribute,
// where, by), computed over the page data: how many records, or the sum, average, least or most of an attribute,
// of those that meet the condition, in all or by a field. The conditions are the runtime's (meta/conditions.ts).
// No DOM, no React.

/** One condition on a value, as the runtime reads it: { condition, value?, field? } or a plain value (equals). */
function holds(record, attribute, test) {
    const v = record?.[attribute];
    const c = test && typeof test === 'object' && 'condition' in test ? test : { condition: 'equals', value: test };
    const other = c.field !== undefined ? record?.[c.field] : c.value;
    const empty = x => x === undefined || x === null || x === '';
    switch (c.condition) {
        case 'present': case 'filled': return !empty(v);
        case 'absent': return empty(v);
        case 'equals': return String(v) === String(other);
        case 'notEquals': return String(v) !== String(other);
        case 'in': return [].concat(other ?? []).map(String).includes(String(v));
        case 'notIn': return ![].concat(other ?? []).map(String).includes(String(v));
        case 'less': return !empty(v) && !empty(other) && v < other;
        case 'atMost': return !empty(v) && !empty(other) && v <= other;
        case 'greater': return !empty(v) && !empty(other) && v > other;
        case 'atLeast': return !empty(v) && !empty(other) && v >= other;
        default: return false;
    }
}

export class Measures {
    /** Whether a record meets a measure's `where` (every attribute's condition). */
    static meets(record, where = {}) {
        return Object.entries(where).every(([attribute, test]) => holds(record, attribute, test));
    }

    /** One measure's value over rows: a number, or null when there is nothing to take it of. */
    static value(rows, { aggregate, attribute }) {
        if (aggregate === 'count') return rows.length;
        const xs = rows.map(r => Number(r[attribute])).filter(x => !Number.isNaN(x));
        if (!xs.length) return null;
        if (aggregate === 'sum') return xs.reduce((a, b) => a + b, 0);
        if (aggregate === 'avg') return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100;
        if (aggregate === 'min') return Math.min(...xs);
        if (aggregate === 'max') return Math.max(...xs);
        return null;
    }

    /**
     * Every measure over the records: [{ title, aggregate, value, groups? }], `groups` ([{ key, value }], the largest
     * first) when the measure is `by` a field. `label(field, key)` names a group (a reference's record by its label).
     */
    static of(records, measures = [], label = (_, key) => key) {
        return measures.map(m => {
            const rows = records.filter(r => !r._removed && Measures.meets(r, m.where));
            const out = { title: m.title, aggregate: m.aggregate, value: Measures.value(rows, m) };
            if (m.by) {
                const byKey = new Map();
                for (const r of rows) { const k = String(r[m.by] ?? ''); byKey.set(k, [...(byKey.get(k) ?? []), r]); }
                out.groups = [...byKey].map(([key, rs]) => ({ key, label: label(m.by, key), value: Measures.value(rs, m) }))
                    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
            }
            return out;
        });
    }
}
