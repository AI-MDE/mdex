// The Tree panel (mde specs/design/framework/ui-tree-and-system-fields.md): records nested under a parent of their own
// kind (projects with sub-projects), each under its parent, folding and unfolding. It is a List in all else: its rows
// come from page.view(name), choosing one chooses the record, a new one is a draft row the page's Save sends. A search
// keeps the matching records and the branches leading to them. The folding is kept per page and panel.
import { useMemo, useState } from 'react';
import { Field } from './Field.jsx';
import { forest, withAncestors } from '../nesting.js';

const keep = (name) => `mde.pages.tree.${location?.pathname ?? ''}.${name}`;
function remembered(name) {
    try { return new Set(JSON.parse(localStorage.getItem(keep(name)) ?? '[]')); } catch { return new Set(); }
}

export function TreePanel({ page, name, spec }) {
    const [term, setTerm] = useState('');
    const [open, setOpen] = useState(() => remembered(name));
    const v = page.view(name, '', null);
    const parentField = spec.parent;
    const label = v.fields.find(f => f.field !== parentField) ?? v.fields[0];
    const rest = v.fields.filter(f => f !== label && f.field !== parentField).slice(0, 3);
    const { roots, children } = useMemo(() => forest(v.rows, parentField), [v.rows, parentField]);
    const t = term.trim().toLowerCase();
    const matches = t ? v.rows.filter(r => (spec.search ?? v.fields.map(f => f.field)).some(f => String(r.values[f] ?? '').toLowerCase().includes(t))) : null;
    const shown = matches ? withAncestors(v.rows, parentField, matches) : null;
    const toggle = key => {
        const next = new Set(open);
        next.has(key) ? next.delete(key) : next.add(key);
        setOpen(next);
        try { localStorage.setItem(keep(name), JSON.stringify([...next])); } catch { /* not kept */ }
    };
    const addUnder = parentKey => page.add(name, parentKey != null ? { [parentField]: parentKey } : undefined);
    // each node's place among its siblings (the first can't move up, the last down)
    const place = useMemo(() => {
        const at = new Map();
        for (const list of [roots, ...children.values()]) list.forEach((r, i) => at.set(String(r.key), [i, list.length]));
        return at;
    }, [roots, children]);
    const siblingAt = key => place.get(key)?.[0] ?? 0;
    const siblingsOf = key => ({ length: place.get(key)?.[1] ?? 1 });
    // Moved under another parent by dragging it onto that node, or onto the tree's empty space for the top level; its
    // children follow (they still name it as their parent). Kept in the draft until Save, as any edit.
    const [dragged, setDragged] = useState(null);
    const [refused, setRefused] = useState(null);
    const drop = (e, to) => {
        e.preventDefault(); e.stopPropagation();
        const key = e.dataTransfer.getData('text/x-tree-node') || dragged;
        setDragged(null);
        setRefused(null);
        if (key && key !== to) try { page.reparent(name, key, to); } catch (error) { setRefused(error.message); }
    };

    const node = (r, depth) => {
        const key = String(r.key);
        if (shown && !shown.has(key)) return null;
        const kids = children.get(key) ?? [];
        const expanded = shown ? true : open.has(key);
        return (
            <li key={key} role="treeitem" aria-expanded={kids.length ? expanded : undefined} aria-selected={!!r.chosen} aria-level={depth + 1}>
                <div className={['tree-row', r.chosen && 'chosen', r.isNew && 'new', r.removed && 'removed', dragged && dragged !== key && 'drop-target'].filter(Boolean).join(' ')}
                    style={{ paddingLeft: 6 + depth * 18 }}
                    draggable={!!v.reparent && !r.isNew && !r.removed}
                    onDragStart={v.reparent ? e => { e.stopPropagation(); e.dataTransfer.setData('text/x-tree-node', key); e.dataTransfer.effectAllowed = 'move'; setDragged(key); } : undefined}
                    onDragEnd={v.reparent ? () => setDragged(null) : undefined}
                    onDragOver={v.reparent ? e => { if (dragged && dragged !== key) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } } : undefined}
                    onDrop={v.reparent ? e => drop(e, key) : undefined}
                    onClick={spec.chooses && !r.removed ? () => page.choose(spec.chooses, r.key) : undefined}>
                    {kids.length
                        ? <button className="quiet tree-fold" aria-label={expanded ? 'Fold' : 'Unfold'} onClick={e => { e.stopPropagation(); toggle(key); }}>{expanded ? '▾' : '▸'}</button>
                        : <span className="tree-fold" aria-hidden="true">·</span>}
                    <span className="tree-label">{label ? <Field f={label} value={r.values[label.field]} record={r.values} /> : key}</span>
                    {kids.length > 0 && <span className="tree-count" title={`${kids.length} under it`}>{kids.length}</span>}
                    {rest.map(f => <span key={f.field} className="tree-more"><Field f={f} value={r.values[f.field]} record={r.values} /></span>)}
                    {v.reorder && !r.isNew && !r.removed && <span className="tree-move">
                        <button className="quiet" aria-label={`Move ${String(r.values[label?.field] ?? key)} up`} title="Move up among its siblings (kept when the page is saved)" disabled={page.busy || siblingAt(key) === 0}
                            onClick={e => { e.stopPropagation(); page.move(name, r.key, -1); }}>↑</button>
                        <button className="quiet" aria-label={`Move ${String(r.values[label?.field] ?? key)} down`} title="Move down among its siblings (kept when the page is saved)" disabled={page.busy || siblingAt(key) === siblingsOf(key).length - 1}
                            onClick={e => { e.stopPropagation(); page.move(name, r.key, 1); }}>↓</button></span>}
                    {v.may.add.ok && !r.isNew && !r.removed && <button className="quiet tree-add" title="Add one under it" aria-label={`Add under ${String(r.values[label?.field] ?? key)}`}
                        onClick={e => { e.stopPropagation(); addUnder(r.key); if (!open.has(key)) toggle(key); }}>＋</button>}
                </div>
                {kids.length > 0 && expanded && <ul role="group">{kids.map(k => node(k, depth + 1))}</ul>}
            </li>
        );
    };

    return (
        <>
            {spec.search !== false && <input className="search" type="search" placeholder="Search" value={term} onChange={e => setTerm(e.target.value)} aria-label={`Search ${spec.title ?? name}`} />}
            {roots.length
                ? <>
                    <ul className="tree" role="tree" aria-label={spec.title ?? name}>{roots.map(r => node(r, 0))}</ul>
                    {dragged && <div className="tree-top-drop" onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDrop={e => drop(e, null)}>
                        Drop here to make it a top-level one</div>}
                </>
                : <p className="empty">{v.empty ?? 'None.'}</p>}
            {refused && <p className="error" role="alert">{refused}</p>}
            {matches && !matches.length && <p className="empty">Nothing matches “{term}”.</p>}
            {v.may.add.ok && <div className="add-row"><button className="quiet" onClick={() => addUnder(null)}>+ Add {v.entity.replace(/-/g, ' ')}</button></div>}
        </>
    );
}
