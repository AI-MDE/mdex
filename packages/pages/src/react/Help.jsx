// The Help add-on (mde specs/design/framework/pages-extensions.md, add-ons): one "?" on a panel's title bar, its note
// the entity's description from the model, then each field the panel shows that has one (label: description). Not a
// "?" beside every field (too many: Ralph, 2026-12-10); the fields' help is a click away at the top of their panel.
// Nothing where there is no description. A page turns it off with "addons": { "help": false }
// (the orchestrator then gives no help text). The "?" doesn't pass its click on: a column heading sorts on a click,
// a title bar folds its panel.
import { useEffect, useRef, useState } from 'react';

const placeOf = r => ({ left: Math.max(8, Math.min(r.left, innerWidth - 360)), top: r.bottom + 6 });

export function Help({ text, about, items = [] }) {
    const [at, setAt] = useState(null);                 // the note's place on the screen, when open
    const button = useRef(null);
    useEffect(() => {
        if (!at) return;
        const close = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !button.current?.contains(e.target)) setAt(null); };
        // scrolled (the page, or a table bringing the "?" into view as it is clicked): the note follows its "?"
        const follow = () => { const r = button.current?.getBoundingClientRect(); if (r) setAt(placeOf(r)); };
        addEventListener('pointerdown', close); addEventListener('keydown', close); addEventListener('scroll', follow, true);
        return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', close); removeEventListener('scroll', follow, true); };
    }, [at]);
    if (!text && !items.length) return null;
    const open = e => {
        e.stopPropagation(); e.preventDefault();
        if (at) { setAt(null); return; }
        setAt(placeOf(e.currentTarget.getBoundingClientRect()));
    };
    return (
        <span className="help">
            <button ref={button} type="button" className="help-mark" aria-label={`About ${about}`} aria-expanded={!!at} title={text || `About ${about}`}
                onClick={open} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} draggable={false}
                onDragStart={e => { e.preventDefault(); e.stopPropagation(); }}>?</button>
            {at && <span className="help-note" role="note" style={{ left: at.left, top: at.top }}>
                <b>{about}</b> {text}
                {items.length > 0 && <ul>{items.map(i => <li key={i.label}><b>{i.label}</b>: {i.text}</li>)}</ul>}
            </span>}
        </span>
    );
}
