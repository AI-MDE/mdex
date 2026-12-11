import { useNavigation } from './Navigation.js';
import { Extensions } from '../extensions.js';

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

// A value drawn by its property's role in the model: the same field looks the same on every page and in every app. A
// control an application registered (extensions.js) draws it its own way, empty values too.
export function Field({ f, value, record }) {
    const own = Extensions.shared.control(f.control);
    if (own && !own.builtIn && own.View) return <own.View f={f} value={value} record={record} />;
    return <BuiltInField f={f} value={value} />;
}
function BuiltInField({ f, value }) {
    if (value == null || value === '') return <span className="none">—</span>;
    switch (f.control) {
        case 'title': return <strong>{value}</strong>;
        // the value's name when the design gives one (valueNames), the value itself otherwise; the class keeps the value
        case 'badge': return <mark className={`badge s-${value}`} title={f.choices ? String(value) : undefined}>{f.choices?.find(o => o.value === String(value))?.label ?? value}</mark>;
        case 'link': return <LinkValue f={f} value={value} />;
        // a date (2026-12-09), or a date and time (2026-12-09T20:49:42Z, shown in this browser's time zone)
        case 'date': {
            const timed = /T\d/.test(String(value)), d = new Date(timed ? value : value + 'T00:00');
            if (Number.isNaN(d.getTime())) return <span>{String(value)}</span>;
            const day = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
            return <time dateTime={value}>{timed ? `${day}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : day}</time>;
        }
        case 'number': return <span className="num">{value}</span>;
        case 'contact': return String(value).includes('@') ? <a href={`mailto:${value}`}>{value}</a> : <a href={`tel:${value}`}>{value}</a>;
        case 'checkbox': return <input type="checkbox" checked={!!value} readOnly />;
        default: return <span>{String(value)}</span>;
    }
}
