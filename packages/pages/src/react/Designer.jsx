// The page designer (docs/layout.md §5; OWF B26, B36–B38, B45, B48): an administrator changes the page's own layout
// over the live page and saves it for everyone. Every change is the tree's (tree.js), made on a copy and kept only when
// the layout stays right; one that would not is refused with the reason. Undo and redo cover the session (Ctrl+Z, Ctrl+Y).
// A selected cell's options are in one panel (its panel, arrangement, order, size, bar and controls, split, move,
// remove); a panel is moved by Move… then a click where it goes, or by dragging its title.
import { useEffect, useRef, useState } from 'react';
import * as T from '../tree.js';
import { TitleBar, CONTROLS } from './Layout.jsx';

const title = n => n ? n.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Empty container';

/** The designer's state: the draft layout, the selected cell, the panel being moved, undo and redo, what was said. */
export function useDesigner(layout, known) {
    const [draft, setDraft] = useState(layout);
    const [selected, setSelected] = useState(null);
    const [moving, setMoving] = useState(null);
    const [note, setNote] = useState({ text: '', bad: false });
    const h = useRef(T.history()), latest = useRef(draft), names = useRef(known);
    names.current = [...new Set([...names.current, ...known])];
    latest.current = draft;
    const keep = (next, said) => { T.record(h.current, latest.current); latest.current = next; setDraft(next); setNote({ text: said, bad: false }); };
    const d = {
        draft, selected, moving, note, known,
        /** A new panel's name, known before the change that places it. */
        know: name => { names.current = [...names.current, name]; },
        dirty: JSON.stringify(draft) !== JSON.stringify(layout),
        canUndo: h.current.undo.length > 0, canRedo: h.current.redo.length > 0,
        select: id => { setSelected(id); setMoving(null); },
        move: panel => { setMoving(panel); setNote({ text: '', bad: false }); },
        /** A change, kept when the layout stays right; else refused with the reason. */
        change(fn, said) {
            const { next, bad } = T.tryChange(latest.current, fn, names.current);
            setMoving(null);
            if (bad) { setNote({ text: `Not done: ${bad}`, bad: true }); return false; }
            keep(next, said);
            if (selected && !T.find(next, selected)) setSelected(null);
            return true;
        },
        /** A boundary drag: one step of undo for the whole drag, each move applied as it comes. */
        resizeStart() { T.record(h.current, latest.current); },
        resize(id, j, dd) { try { const next = T.resize(latest.current, id, j, dd); latest.current = next; setDraft(next); } catch { /* not a boundary */ } },
        undo() { const was = T.step(h.current, latest.current, true); if (was) { latest.current = was; setDraft(was); setNote({ text: 'Undone', bad: false }); } },
        redo() { const was = T.step(h.current, latest.current, false); if (was) { latest.current = was; setDraft(was); setNote({ text: 'Redone', bad: false }); } },
        say: (text, bad = false) => setNote({ text, bad }),
    };
    useEffect(() => {                          // the edges to drop on take drops while a panel is dragged
        const on = () => document.body.classList.add('dragging'), off = () => document.body.classList.remove('dragging');
        addEventListener('dragstart', on); addEventListener('dragend', off, true); addEventListener('drop', off, true);
        return () => { off(); removeEventListener('dragstart', on); removeEventListener('dragend', off, true); removeEventListener('drop', off, true); };
    }, []);
    useEffect(() => {
        const key = e => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); d.undo(); }
            else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); d.redo(); }
            else if (e.key === 'Escape') { if (moving) setMoving(null); else setSelected(null); }
        };
        addEventListener('keydown', key);
        return () => removeEventListener('keydown', key);
    });
    return d;
}

/** The bar over the page while designing: the page's own commands; then the selected cell's options. */
export function DesignBar({ d, panels, saved, dirty = d.dirty, onSave, onReset, onClose, onNewPanel }) {
    const off = T.panelsOf(d.draft), missing = Object.keys(panels).filter(p => !off.includes(p));
    return (
        <div className="design-bar" role="toolbar" aria-label="Page designer">
            <div className="row">
                <strong>Designing this page</strong>
                <button onClick={d.undo} disabled={!d.canUndo} title="Ctrl+Z">Undo</button>
                <button onClick={d.redo} disabled={!d.canRedo} title="Ctrl+Y">Redo</button>
                {missing.length > 0 && (
                    <select aria-label="Add panel" value="" onChange={e => {
                        const p = e.target.value;
                        d.change(t => T.dock(t, p, d.selected ?? t.id, 'bottom'), `${title(p)} added`);
                    }}>
                        <option value="">+ Add panel…</option>
                        {missing.map(p => <option key={p} value={p}>{title(p)}</option>)}
                    </select>
                )}
                {onNewPanel && <button onClick={onNewPanel}>+ New panel</button>}
                {d.note.text && <span className={d.note.bad ? 'note bad' : 'note'} role="status">{d.note.text}</span>}
                <span className="spacer" />
                {saved && <button className="quiet" onClick={onReset}>Back to the original</button>}
                <button className="quiet" onClick={onClose}>{dirty ? 'Discard' : 'Close'}</button>
                <button onClick={onSave} disabled={!dirty}>Save for everyone</button>
            </div>
            {d.moving
                ? <div className="row moving"><span>Moving <b>{title(d.moving)}</b>: click where it goes, on another panel (swap, or a side of it) or an empty container.</span><button className="quiet" onClick={() => d.move(null)}>Cancel (Esc)</button></div>
                : !d.selected && <div className="row"><span className="what">Click a panel to change it. Drag a title onto another to swap them, or onto a side of one to place it there.</span></div>}
        </div>
    );
}

/** The selected cell's options, beside the page (OWF's block dialog, B36): each section one kind of change. */
export function CellOptions({ d, panels, onEditPanel }) {
    const [n, setN] = useState(2);
    const sel = d.selected && T.find(d.draft, d.selected);
    if (!sel || d.moving) return null;
    const { cell, parent, index } = sel, id = cell.id, g = cell.group, pg = parent?.group;
    const on = T.panelsOf(d.draft), free = Object.keys(panels).filter(p => !on.includes(p));
    const kind = g ? (g.presentation === 'tabs' ? 'Tabs' : g.orientation === 'horizontal' ? 'Side by side' : 'One above the other') : null;
    const size = pg?.sizes?.[index];
    const c = cell.controls ?? {};
    const Section = ({ name, children }) => <section><h4>{name}</h4><div className="opts">{children}</div></section>;
    return (
        <aside className="cell-options" aria-label="Cell options" onClick={e => e.stopPropagation()}>
            <header>
                <b>{g ? `${kind}: ${g.cells.length} cells` : title(cell.panel)}</b>
                <button className="x" aria-label="Close the options" onClick={() => d.select(null)}>✕</button>
            </header>
            {parent && <button className="link" onClick={() => d.select(parent.id)}>↖ The group around it</button>}

            {!g && (
                <Section name="Its panel">
                    <select aria-label="Its panel" value={cell.panel ?? ''} onChange={e => {
                        const p = e.target.value;
                        if (!p) return d.change(t => { const x = structuredClone(t); T.find(x, id).cell.panel = ''; delete T.find(x, id).cell.controls; return x; }, 'Emptied: a container');
                        if (on.includes(p)) return d.change(t => cell.panel ? T.swap(t, p, cell.panel) : T.place(t, p, id), `${title(p)} moved here`);
                        d.change(t => { const x = structuredClone(t); T.find(x, id).cell.panel = p; return x; }, `${title(p)} here`);
                    }}>
                        <option value="">Empty container</option>
                        {free.length > 0 && <optgroup label="Not on the page">{free.map(p => <option key={p} value={p}>{title(p)}</option>)}</optgroup>}
                        <optgroup label="On the page (moved here)">{on.map(p => <option key={p} value={p}>{title(p)}{p === cell.panel ? ' ✓' : ''}</option>)}</optgroup>
                    </select>
                    {cell.panel && <button onClick={() => d.move(cell.panel)}>Move…</button>}
                    {cell.panel && onEditPanel && <button onClick={() => onEditPanel(cell.panel)}>Edit the panel…</button>}
                </Section>
            )}

            {g && (
                <Section name="Arrangement">
                    <select aria-label="Arrangement" value={g.presentation ?? g.orientation}
                        onChange={e => { const k = e.target.value, label = e.target.selectedOptions[0].text; d.change(t => T.setArrangement(t, id, k), `Arranged: ${label.toLowerCase()}`); }}>
                        <option value="horizontal">Side by side</option>
                        <option value="vertical">One above the other</option>
                        <option value="tabs">Tabs</option>
                    </select>
                    {g.presentation !== 'tabs' && <label><input type="checkbox" checked={!!g.together} onChange={e => d.change(t => T.setTogether(t, id, e.target.checked), e.target.checked ? 'One title bar for its panels' : 'A title bar each')} /> One title bar for its panels</label>}
                </Section>
            )}

            {pg && (
                <Section name={pg.presentation === 'tabs' ? 'Its place among the tabs' : 'Its place in the group'}>
                    <button disabled={index === 0} onClick={() => d.change(t => T.moveWithin(t, id, -1), 'Moved earlier')}>{pg.orientation === 'vertical' && pg.presentation !== 'tabs' ? '↑ Up' : '← Earlier'}</button>
                    <button disabled={index === pg.cells.length - 1} onClick={() => d.change(t => T.moveWithin(t, id, 1), 'Moved later')}>{pg.orientation === 'vertical' && pg.presentation !== 'tabs' ? '↓ Down' : 'Later →'}</button>
                </Section>
            )}

            {pg?.sizes && (
                <Section name="Size">
                    {pg.orientation === 'vertical' && (
                        <label><input type="checkbox" checked={size === 'auto'} onChange={e => d.change(t => T.setSize(t, id, e.target.checked ? 'auto' : 100 / pg.cells.length), e.target.checked ? 'Fits its contents' : 'A share of the room')} /> Fit its contents</label>
                    )}
                    {size !== 'auto' && (
                        <label>Share <input key={`${id}:${size}`} type="number" aria-label="Share" min="5" max="95" step="1" defaultValue={Math.round(size)}
                            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                            onBlur={e => Number(e.target.value) !== Math.round(size) && d.change(t => T.setSize(t, id, Number(e.target.value)), `${Number(e.target.value)} % of the room`)} /> % {pg.orientation === 'vertical' ? 'of the height' : 'of the width'}</label>
                    )}
                    <label><input type="checkbox" checked={cell.resize !== false} onChange={e => d.change(t => T.setResizable(t, id, e.target.checked), e.target.checked ? 'People may resize it' : 'People may not resize it')} /> People may resize it</label>
                </Section>
            )}

            {!g && cell.panel && (
                <Section name="Bar and controls">
                    {CONTROLS.map(([k, label]) => (
                        <label key={k}><input type="checkbox" checked={c[k] !== false} disabled={k !== 'bar' && c.bar === false}
                            onChange={e => d.change(t => T.setControls(t, id, { [k]: e.target.checked ? undefined : false }), `${label} ${e.target.checked ? 'on' : 'off'}`)} /> {label}</label>
                    ))}
                </Section>
            )}

            <Section name="Split">
                <label>Into <select aria-label="Split into" value={n} onChange={e => setN(+e.target.value)}>{[2, 3, 4].map(k => <option key={k}>{k}</option>)}</select></label>
                <button onClick={() => d.change(t => T.split(t, id, 'horizontal', n), `Split into ${n}, side by side`)}>⬌ Side by side</button>
                <button onClick={() => d.change(t => T.split(t, id, 'vertical', n), `Split into ${n}, one above the other`)}>⬍ One above the other</button>
                {!g && cell.panel && <button onClick={() => d.change(t => T.makeTabs(t, id), 'Made tabs: a new empty tab')}>⧉ Make it tabs</button>}
            </Section>

            <Section name="More">
                {parent && <button onClick={() => d.change(t => T.addSibling(t, id, true), 'Added before')}>+ Before</button>}
                {parent && <button onClick={() => d.change(t => T.addSibling(t, id), 'Added after')}>+ After</button>}
                {g && <button onClick={() => confirm('Unsplit: everything inside it goes. Unsplit?') && d.change(t => T.unsplit(t, id), 'Unsplit: an empty container')}>Unsplit</button>}
                <button className="danger" onClick={() => (!g || confirm('Remove it, with everything inside it?')) && d.change(t => T.remove(t, id), 'Removed')}>Remove</button>
            </Section>
        </aside>
    );
}

/** A leaf while designing: selectable; its title dragged (swap) and its sides dropped on (dock); while a panel is being
 *  moved, it shows where that panel can go. An empty container takes a panel dropped or chosen. Its panel drawn, inert. */
export function DesignLeaf({ d, cell, panels, children }) {
    const [zone, setZone] = useState('');
    const name = cell.panel, selected = d.selected === cell.id;
    const accepts = e => [...e.dataTransfer.types].includes('text/x-panel');
    const put = (from, side) => {
        if (!from || from === name) return;
        if (!name) d.change(t => T.place(t, from, cell.id), `${title(from)} put in the empty container`);
        else if (side === 'center') d.change(t => T.swap(t, from, name), `${title(from)} and ${title(name)} changed places`);
        else d.change(t => T.dock(t, from, cell.id, side), `${title(from)} placed ${side === 'left' || side === 'right' ? 'to the ' + side : side === 'top' ? 'above' : 'below'} ${title(name)}`);
    };
    const drop = (e, side) => { e.preventDefault(); e.stopPropagation(); setZone(''); put(e.dataTransfer.getData('text/x-panel'), side); };
    const zones = ['left', 'right', 'top', 'bottom', 'center'].map(side => (
        <div key={side} className={`dock ${side}${zone === side ? ' on' : ''}`} data-dock={side}
            onDragOver={e => { if (accepts(e)) { e.preventDefault(); setZone(side); } }} onDragLeave={() => setZone('')} onDrop={e => drop(e, side)} />
    ));
    // a panel being moved: this cell's targets, as buttons
    const targets = d.moving && d.moving !== name && (
        <div className="move-targets" role="group" aria-label={`Move ${title(d.moving)} to ${title(name)}`} onClick={e => e.stopPropagation()}>
            {name ? <>
                <button onClick={() => put(d.moving, 'center')}>⇄ Swap</button>
                <button onClick={() => put(d.moving, 'left')}>← Left</button>
                <button onClick={() => put(d.moving, 'top')}>↑ Above</button>
                <button onClick={() => put(d.moving, 'bottom')}>↓ Below</button>
                <button onClick={() => put(d.moving, 'right')}>Right →</button>
            </> : <button onClick={() => put(d.moving, 'in')}>Put it here</button>}
        </div>
    );
    if (!name) {
        return (
            <section className={`block empty-cell designing${selected ? ' selected' : ''}${zone ? ' drop' : ''}`} data-cell={cell.id}
                onClick={e => { e.stopPropagation(); d.select(cell.id); }}
                onDragOver={e => { if (accepts(e)) { e.preventDefault(); setZone('in'); } }} onDragLeave={() => setZone('')} onDrop={e => drop(e, 'in')}>
                <p>Empty container</p>
                <select aria-label="Put a panel" value="" onClick={e => e.stopPropagation()} onChange={e => { const p = e.target.value; d.change(t => T.place(t, p, cell.id), `${title(p)} put in the empty container`); }}>
                    <option value="">Put a panel…</option>
                    {Object.keys(panels).map(p => <option key={p} value={p}>{title(p)}{T.panelsOf(d.draft).includes(p) ? ' (moved here)' : ''}</option>)}
                </select>
                {targets}
            </section>
        );
    }
    return (
        <section className={`block designing${selected ? ' selected' : ''}${d.moving === name ? ' being-moved' : ''}`} data-panel={name} data-cell={cell.id}
            onClickCapture={e => { if (e.target.closest('.move-targets')) return; if (!e.target.closest('h2')) { e.stopPropagation(); e.preventDefault(); } if (!d.moving) d.select(cell.id); }}>
            <TitleBar panel={name} title={panels[name]?.title ?? title(name)} faint={cell.controls?.bar === false}
                onSwap={(a, b) => put(a, 'center')} />
            <div className="inert">{children}</div>
            {zones}
            {targets}
        </section>
    );
}
