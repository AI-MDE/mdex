import { useNavigation } from './Navigation.js';

// A reference: shown by its record's label when the page's lookup gives one, and a link to the page that views that
// record when the page catalog has one for this person (Navigation).
function LinkValue({ f, value }) {
    const nav = useNavigation();
    const choice = f.options?.find(o => typeof o === 'object' && o.value === String(value));
    const label = choice?.label ?? value;
    const link = { entity: f.entity, function: 'view', record: String(value) };
    const href = nav?.href(link);
    return href
        ? <a className="link" href={href} title={f.entity} onClick={e => { e.stopPropagation(); if (nav.open(link)) e.preventDefault(); }}>{label}</a>
        : <span className="link" title={f.entity}>{label}</span>;
}

// A value drawn by its property's role in the model: the same field looks the same on every page and in every app.
export function Field({ f, value }) {
    if (value == null || value === '') return <span className="none">—</span>;
    switch (f.control) {
        case 'title': return <strong>{value}</strong>;
        case 'badge': return <mark className={`badge s-${value}`}>{value}</mark>;
        case 'link': return <LinkValue f={f} value={value} />;
        case 'date': return <time dateTime={value}>{new Date(value + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</time>;
        case 'number': return <span className="num">{value}</span>;
        case 'contact': return String(value).includes('@') ? <a href={`mailto:${value}`}>{value}</a> : <a href={`tel:${value}`}>{value}</a>;
        case 'checkbox': return <input type="checkbox" checked={!!value} readOnly />;
        default: return <span>{String(value)}</span>;
    }
}
