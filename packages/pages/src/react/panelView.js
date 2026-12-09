// A person's view of a page's panels (OWF panels.js, B37, B50, B53), kept in their browser: which are folded,
// auto-hidden (a strip; a click opens it, a click elsewhere folds it again) or closed (View ▾ brings them back); the
// height they gave one (its bottom edge); a table's columns (shown, their order, their widths); a group side by side or
// stacked (⇄). One panel at a time is maximized (Esc puts it back), not kept. A panel is named by its panel; a group with
// one title bar (panels together) by its cell id.
import { useEffect, useState } from 'react';

const EMPTY = { folded: [], autoHidden: [], closed: [], heights: {}, columns: {}, ways: {} };
const keyOf = page => `page-view:${page.id ?? page.title}`;
const read = page => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(keyOf(page)) ?? '{}') }; } catch { return { ...EMPTY }; } };
const isEmpty = v => !v.folded.length && !v.autoHidden.length && !v.closed.length && !Object.keys(v.heights).length && !Object.keys(v.columns).length && !Object.keys(v.ways).length;

export function usePanelView(page) {
    const [v, setV] = useState(() => read(page));
    const [maximized, setMax] = useState(null);
    const [peek, setPeek] = useState(null);
    const put = next => { if (isEmpty(next)) localStorage.removeItem(keyOf(page)); else localStorage.setItem(keyOf(page), JSON.stringify(next)); setV(next); };
    const flip = (k, n) => put({ ...v, [k]: v[k].includes(n) ? v[k].filter(x => x !== n) : [...v[k], n] });
    const without = (o, k) => { const { [k]: _, ...rest } = o; return rest; };
    useEffect(() => {                                   // Esc: the maximized panel back; a click elsewhere folds a strip
        // an open menu (… or View ▾) closes on a click outside it, or Esc
        const shut = keep => document.querySelectorAll('details.pmore[open], details.view-menu[open]').forEach(d => { if (d !== keep) d.removeAttribute('open'); });
        const key = e => { if (e.key === 'Escape') { setMax(null); setPeek(null); shut(); } };
        const click = e => { shut(e.target.closest('details')); if (peek && !e.target.closest(`[data-key="${CSS.escape(peek)}"]`)) setPeek(null); };
        addEventListener('keydown', key); addEventListener('click', click, true);
        return () => { removeEventListener('keydown', key); removeEventListener('click', click, true); };
    }, [peek]);
    return {
        maximized, any: !isEmpty(v), closedList: v.closed,
        folded: n => v.folded.includes(n), fold: n => { if (maximized === n) setMax(null); else flip('folded', n); },
        autoHidden: n => v.autoHidden.includes(n), autoHide: n => { setPeek(null); flip('autoHidden', n); },
        peeking: n => peek === n, peek: n => setPeek(p => p === n ? null : n),
        closed: n => v.closed.includes(n),
        close: n => { setMax(m => m === n ? null : m); put({ ...v, closed: [...new Set([...v.closed, n])] }); },
        reopen: n => put({ ...v, closed: v.closed.filter(x => x !== n) }),
        maximize: n => setMax(m => m === n ? null : n),
        height: n => v.heights[n] ?? null,
        setHeight: (n, px) => put({ ...v, heights: px == null ? without(v.heights, n) : { ...v.heights, [n]: Math.round(px) } }),
        columns: n => v.columns[n] ?? null,
        setColumns: (n, c) => put({ ...v, columns: c ? { ...v.columns, [n]: c } : without(v.columns, n) }),
        way: id => v.ways[id] ?? null,
        setWay: (id, w) => put({ ...v, ways: w ? { ...v.ways, [id]: w } : without(v.ways, id) }),
        ways: v.ways,
        reset: () => { put({ ...EMPTY }); setMax(null); setPeek(null); },
    };
}
