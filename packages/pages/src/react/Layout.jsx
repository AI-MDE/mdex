// The layout tree drawn (docs/layout.md): a group as a row or a column of its cells, each number a share of the room,
// "auto" as tall as its contents, tabs one at a time (the open one on the address), panels together under one title
// bar. A person's own changes (§4): a boundary dragged between two cells, a title bar dropped on another panel to swap
// them, handed to the page to keep. A cell the person closed is not drawn; one folded beside others folds sideways into a
// narrow upright strip, its room given to them (OWF panels.js foldSideways).
import { useRef, useState } from 'react';
import { Help } from './Help.jsx';

export function Layout({ cell, leaf, onResize, onSwap, onResizeStart, selected, hidden, narrow, together }) {
    return <Cell cell={cell} leaf={leaf} onResize={onResize} onSwap={onSwap} ctx={{ onResizeStart, selected, hidden, narrow, together }} />;
}

function Cell({ cell, leaf, onResize, onSwap, ctx = {}, inGroup = false }) {
    if (!cell.group) return leaf(cell, { onSwap, noBar: inGroup });
    const g = cell.group;
    if (g.presentation === 'tabs') return <Tabs cell={cell} leaf={leaf} onResize={onResize} onSwap={onSwap} ctx={ctx} />;
    const row = g.orientation === 'horizontal';
    const shown = g.cells.map((c, i) => [c, i]).filter(([c]) => !gone(c, ctx));
    if (!shown.length) return null;
    const inner = (
        <Group row={row} id={cell.id} sizes={shown.map(([, i]) => g.sizes?.[i] ?? 1)} at={shown.map(([, i]) => i)}
            fixed={shown.map(([c]) => c.resize === false)} narrow={shown.map(([c]) => row && !!ctx.narrow?.(c))} onResize={onResize} ctx={ctx}>
            {shown.map(([c]) => <Cell key={c.id} cell={c} leaf={leaf} onResize={onResize} onSwap={onSwap} ctx={ctx} inGroup={inGroup || !!(g.together && ctx.together)} />)}
        </Group>
    );
    return g.together && ctx.together && !inGroup ? ctx.together(cell, inner) : inner;
}

/** A cell not drawn: a leaf the person closed (or with nothing to show), or a group all of whose leaves are. */
const gone = (c, ctx) => !!ctx.hidden && (ctx.hidden(c) || (!!c.group && c.group.cells.every(x => gone(x, ctx))));

function Group({ row, id, sizes, at, fixed, narrow, onResize, ctx, children }) {
    const box = useRef(null), kids = [].concat(children);
    const flex = (s, j) => narrow[j] ? { flex: '0 0 38px' } : s === 'auto' ? { flex: '0 0 auto' } : { flex: `${s} 1 0`, [row ? 'minWidth' : 'minHeight']: 0 };
    function drag(j, e) {
        e.preventDefault();
        ctx.onResizeStart?.();
        const r = box.current.getBoundingClientRect(), whole = row ? r.width : r.height;
        const total = sizes.filter((s, k) => s !== 'auto' && !narrow[k]).reduce((a, b) => a + b, 0);
        const start = row ? e.clientX : e.clientY;
        let done = 0;
        const move = ev => { const d = ((row ? ev.clientX : ev.clientY) - start) / whole * total; onResize(id, at[j], d - done); done = d; };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
        addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
    return (
        <div ref={box} className={`group ${row ? 'row' : 'col'}${ctx.selected === id ? ' selected' : ''}`} data-cell={id}>
            {kids.map((k, j) => [
                <div key={k?.key ?? j} className={`slot${narrow[j] ? ' narrow' : ''}`} style={flex(sizes?.[j] ?? 1, j)}>{k}</div>,
                j < kids.length - 1 && typeof sizes?.[j] === 'number' && typeof sizes?.[j + 1] === 'number'
                    && at[j + 1] === at[j] + 1 && !fixed[j] && !fixed[j + 1] && !narrow[j] && !narrow[j + 1]
                    ? <div key={(k?.key ?? j) + '|'} className={`boundary ${row ? 'v' : 'h'}`} data-boundary={`${id}:${at[j]}`} title="Drag to share the room" onPointerDown={e => drag(j, e)} />
                    : null,
            ])}
        </div>
    );
}

/** The open tab of a tabs cell, on the address (?tab.<cell>=<its panel or cell>): a link to the page opens it again. */
const tabParam = id => `tab.${id}`;
function Tabs({ cell, leaf, onResize, onSwap, ctx }) {
    const cells = cell.group.cells.filter(c => !gone(c, ctx));
    const keyOf = c => c.panel || c.id;
    const [open, setOpen] = useState(() => new URLSearchParams(location.search).get(tabParam(cell.id)));
    if (!cells.length) return null;
    const on = cells.find(c => keyOf(c) === open) ?? cells[0];
    const choose = c => {
        const q = new URLSearchParams(location.search);
        q.set(tabParam(cell.id), keyOf(c));
        history.replaceState(history.state, '', '?' + q.toString());
        setOpen(keyOf(c));
    };
    const label = c => c.panel ? title(c.panel) : c.group?.cells.map(x => x.panel ? title(x.panel) : '').filter(Boolean).join(' | ') || 'Empty';
    return (
        <div className={`tabs${ctx.selected === cell.id ? ' selected' : ''}`} data-cell={cell.id}>
            <div role="tablist">{cells.map(c => <button key={c.id} role="tab" aria-selected={c === on} onClick={() => choose(c)}>{label(c)}</button>)}</div>
            <Cell cell={on} leaf={leaf} onResize={onResize} onSwap={onSwap} ctx={ctx} />
        </div>
    );
}
const title = n => n.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());

/** A leaf's controls (OWF B37), each on unless the page turns it off. */
export const CONTROLS = [['bar', 'Title bar'], ['autoHide', 'Auto-hide'], ['min', 'Minimize'], ['max', 'Maximize'], ['close', 'Close']];

/** A panel's title bar (OWF panels.js): its title and count; a click folds it (or puts a maximized one back), a double
 *  click maximizes it; dragged onto another panel's, the two swap. Its … menu: auto-hide, maximize, side by side or
 *  stacked, close, and what its panel adds (a table's columns). `view` is the person's (panelView.js); none while designing. */
export function TitleBar({ panel, title, onSwap, faint, controls, view, count, way, menu, help, helpItems, summary }) {
    const [over, setOver] = useState(false);
    const may = k => controls?.[k] !== false && !!view;
    const close = e => e.currentTarget.closest('details')?.removeAttribute('open');
    return (
        <h2 draggable title="Drag onto another panel to swap them"
            className={[over ? 'drop' : '', faint ? 'faint' : ''].join(' ').trim() || undefined}
            onClick={e => { if (!view || e.target.closest('.pmore')) return; if (view.maximized === panel) view.maximize(panel); else if (may('min')) view.fold(panel); }}
            onDoubleClick={e => { if (may('max') && !e.target.closest('.pmore')) view.maximize(panel); }}
            onDragStart={e => { e.dataTransfer.setData('text/x-panel', panel); e.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={e => { if ([...e.dataTransfer.types].includes('text/x-panel')) { e.preventDefault(); setOver(true); } }}
            onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); const from = e.dataTransfer.getData('text/x-panel'); if (from && from !== panel) onSwap(from, panel); }}>
            <span className="t">{title}{count != null && <span className="count" aria-label={`${count} in ${title}`}>{count}</span>}<Help text={help} about={title} items={helpItems} /></span>
            {summary && <span className="psummary" onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>{summary}</span>}
            {view && (
                <details className="pmore" onClick={e => e.stopPropagation()}>
                    <summary aria-label={`${title}: its options`} title={`${title}: its options`}>…</summary>
                    <div className="pm" role="menu">
                        {may('autoHide') && <button role="menuitem" onClick={e => { close(e); view.autoHide(panel); }}>{view.autoHidden(panel) ? 'Keep open' : 'Auto-hide'}</button>}
                        {may('min') && <button role="menuitem" onClick={e => { close(e); view.fold(panel); }}>{view.folded(panel) ? 'Show' : 'Minimize'}</button>}
                        {may('max') && <button role="menuitem" onClick={e => { close(e); view.maximize(panel); }}>{view.maximized === panel ? 'Restore (Esc)' : 'Maximize'}</button>}
                        {way && <button role="menuitem" onClick={e => { close(e); way.flip(); }}>{way.label}</button>}
                        {may('close') && <button role="menuitem" onClick={e => { close(e); view.close(panel); }}>Close</button>}
                        {menu}
                    </div>
                </details>
            )}
        </h2>
    );
}

/** A panel folded to a strip (auto-hide, or folded beside others): its title, a click opens it. */
export function Strip({ title, upright, onOpen }) {
    return <button className={`pstrip${upright ? ' upright' : ''}`} title={`Show ${title}`} onClick={e => { e.stopPropagation(); onOpen(); }}>{title} ›</button>;
}
