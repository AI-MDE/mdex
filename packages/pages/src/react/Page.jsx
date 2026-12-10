// A page from its JSON: its layout tree (Layout.jsx), each leaf a generic panel by type, all fed by one orchestrator.
// The same component draws any page of any application; only the JSON, the model and the source differ.
// What each person does to it is kept in their browser (docs/layout.md §4): sizes and swaps (the tree's), and their view
// of the panels (panelView.js: folded, auto-hidden, closed, heights, columns, side by side or stacked). View ▾ lists the
// panels, on or off. An administrator designs the page's own layout and saves it for everyone (§5, Designer.jsx).
import { Ref } from './Ref.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as T from '../tree.js';
import { checkPage } from '../check.js';
import { PanelEditor } from './PanelEditor.jsx';
import { personal, remember, resize, swap, walk, setArrangement, find } from '../tree.js';
import { usePage } from './usePage.js';
import { panelComponent, ColumnsMenu } from './panels.jsx';
import { PanelBoundary } from './PanelBoundary.jsx';
import { Layout, TitleBar, Strip } from './Layout.jsx';
import { usePanelView } from './panelView.js';
import { useDesigner, DesignBar, DesignLeaf, CellOptions } from './Designer.jsx';
import { ShareButton } from './Share.jsx';

const title = n => n.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
const KEY = page => `page-layout:${page.id ?? page.title}`;
const readMine = page => { try { return JSON.parse(localStorage.getItem(KEY(page)) ?? 'null'); } catch { return null; } };

/** The page's layout with each person's ⇄ (a group side by side or stacked) over it. */
function withWays(layout, ways) {
    let t = layout;
    for (const [id, w] of Object.entries(ways ?? {})) { const g = find(t, id)?.cell.group; if (g && !g.presentation && g.orientation !== w) t = setArrangement(t, id, w); }
    return t;
}

export function Page({ pageId = null, page: given, saved: wasSaved = false, model, source, store, canDesign = false, tryRoles = false, roles: signedIn = [], authorize = null }) {
    // The person's roles: the signed-in person's (on the runtime, /auth/me), or none (every operation shown) until chosen.
    const [roles, setRoles] = useState(signedIn);
    const [page, setPage] = useState(given);
    const [saved, setSaved] = useState(wasSaved);
    const [designing, setDesigning] = useState(false);
    const p = usePage(given, model, source, roles, authorize);       // the data side: a saved layout changes nothing of it (one read stays)
    const [mine, setMine] = useState(() => readMine(page));
    const view = usePanelView(page);
    const base = useMemo(() => withWays(page.layout, view.ways), [page.layout, view.ways]);
    const layout = useMemo(() => personal(base, mine), [base, mine]);
    const latest = useRef(layout);                 // a drag sends many moves before the next drawing: each builds on the last
    latest.current = layout;
    const keep = next => {
        latest.current = next;
        const m = remember(base, next), empty = !m.sizes && !m.panels;
        if (empty) localStorage.removeItem(KEY(page)); else localStorage.setItem(KEY(page), JSON.stringify(m));
        setMine(empty ? null : m);
    };
    if (p.error) return <main className="page"><p className="error" role="alert">Could not read the page: {p.error} <Ref id={p.errorId} /></p></main>;
    if (!p.ready) return <main className="page"><p className="loading">Loading…</p></main>;

    const nameOf = n => page.panels[n]?.title ?? title(n);
    // The record the page shows (its first Detail's, once saved), for the Share button: a note, a message or a share about it.
    const shownRecord = (() => {
        for (const [n, spec] of Object.entries(page.panels)) {
            if (spec.type !== 'Detail') continue;
            const v = p.view(n);
            if (!v?.record || v.isNew || v.key == null) continue;
            const heading = v.fields.find(f => f.control === 'title') ?? v.fields[0];
            const label = heading ? v.record[heading.field] : null;
            return { entity: v.entity, id: String(v.key), label: label && typeof label === 'object' ? label.label ?? label.id : label ?? null };
        }
        return null;
    })();
    const panelOf = (name, panels = page.panels) => {
        const spec = panels[name], Panel = panelComponent(spec?.type);
        // each panel in its own error boundary: a failing one says so in its block, and the page keeps working
        return Panel ? <PanelBoundary name={name}><Panel page={p} name={name} spec={spec} model={model} cols={view.columns(name)} setCols={c => view.setColumns(name, c)} /></PanelBoundary>
            : <p className="error">No panel type {spec?.type}</p>;
    };
    const parentOf = id => [...walk(layout)].find(x => x.cell.id === id)?.parent;
    // ⇄: the group a cell is in, side by side or stacked, for this person
    const wayFor = id => {
        const g = parentOf(id)?.group, gid = parentOf(id)?.id;
        if (!g || g.presentation === 'tabs') return null;
        const to = g.orientation === 'horizontal' ? 'vertical' : 'horizontal';
        return { label: to === 'vertical' ? 'Stacked' : 'Side by side', flip: () => { if (mine?.sizes?.[gid]) keep(base); view.setWay(gid, page.layout && find(page.layout, gid)?.cell.group.orientation === to ? null : to); } };
    };
    // the Help add-on: the fields a panel shows that the model describes, for the one "?" on its title bar (each field
    // once; the orchestrator gives no help when the page turns the add-on off)
    const helpItems = names => {
        const seen = new Set(), out = [];
        for (const n of names) {
            const v = p.view(n);
            for (const f of [...(v?.fields ?? []), ...(v?.filters ?? []), ...(v?.more?.fields ?? [])])
                if (f.help && !seen.has(f.label)) { seen.add(f.label); out.push({ label: f.label, text: f.help }); }
        }
        return out;
    };
    // What a folded panel still shows in its bar (its spec's `folded: false`: nothing): a list or tree that chooses a
    // record, a dropdown to choose another; a record's details, its label. The page stays usable with the panel small.
    const foldedSummary = name => {
        const spec = page.panels[name];
        if (!spec || spec.folded === false) return null;
        const v = p.view(name);
        const labelOf = r => { const f = v.fields.find(x => x.field !== spec.parent) ?? v.fields[0]; const x = f ? r?.[f.field] : null; return x && typeof x === 'object' ? x.label ?? x.id : x; };
        if (spec.chooses && v.rows?.length) {
            const chosen = v.rows.find(r => r.chosen);
            return (
                <select aria-label={`Choose in ${nameOf(name)}`} value={chosen ? String(chosen.key) : ''} onChange={e => e.target.value && p.choose(spec.chooses, e.target.value)}>
                    {!chosen && <option value="">Choose…</option>}
                    {v.rows.filter(r => !r.removed).map(r => <option key={r.key} value={String(r.key)}>{String(labelOf(r.values) ?? r.key)}</option>)}
                </select>
            );
        }
        if (spec.type === 'Detail' && v.record) {
            const heading = v.fields.find(f => f.control === 'title') ?? v.fields[0];
            const x = heading ? v.record[heading.field] : null;
            return x != null && x !== '' ? <strong>{typeof x === 'object' ? x.label ?? x.id : String(x)}</strong> : null;
        }
        return null;
    };
    // a panel's (or panels together's) block: its bar, its body, its bottom edge; folded, auto-hidden, maximized
    const block = ({ key, cellId, names, controls = {}, resizable = true, body, noBar = false }) => {
        const t = names.map(nameOf).join(' · ');
        const folded = controls.min !== false && view.folded(key), auto = controls.autoHide !== false && view.autoHidden(key) && !view.peeking(key);
        const max = view.maximized === key, h = !folded && !max && resizable ? view.height(key) : null;
        const list = names.length === 1 && page.panels[names[0]]?.type === 'List' ? p.view(names[0]) : null;
        const summary = folded && names.length === 1 ? foldedSummary(names[0]) : null;
        const narrow = (folded || auto) && parentOf(cellId)?.group?.orientation === 'horizontal';
        if (auto) return <section className={`block strip${narrow ? ' upright' : ''}`} data-panel={names[0]} data-key={key} data-cell={cellId}><Strip title={t} upright={narrow} onOpen={() => view.peek(key)} /></section>;
        if (folded && narrow) return <section className="block strip upright" data-panel={names[0]} data-key={key} data-cell={cellId}><Strip title={t} upright onOpen={() => view.fold(key)} /></section>;
        const edge = e => {
            e.preventDefault();
            const sec = e.currentTarget.parentElement, top = sec.getBoundingClientRect().top;
            const mv = ev => view.setHeight(key, Math.max(60, ev.clientY - top));
            const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
            addEventListener('pointermove', mv); addEventListener('pointerup', up);
        };
        return (
            <section className={`block${folded ? ' folded' : ''}${max ? ' maximized' : ''}${view.peeking(key) ? ' peek' : ''}${h ? ' sized' : ''}`}
                data-panel={names[0]} data-key={key} data-cell={cellId} style={h ? { height: h } : undefined}>
                {controls.bar === false || noBar ? null : (
                    <TitleBar panel={key} title={t} controls={controls} view={view} onSwap={(a, b) => keep(swap(latest.current, a, b))}
                        help={names.length === 1 && page.addons?.help !== false ? model.entities[page.panels[names[0]]?.entity]?.description : undefined}
                        helpItems={helpItems(names)}
                        count={list ? (list.paging ? list.paging.total ?? undefined : list.rows.length) : undefined} way={wayFor(cellId)} summary={summary}
                        menu={list && <ColumnsMenu fields={list.fields} cols={view.columns(names[0])} setCols={c => view.setColumns(names[0], c)} />} />
                )}
                {!folded && <div className="body">{body}</div>}
                {!folded && !max && resizable && <span className="edge-h" title="Drag to make it taller or shorter; a double click: as tall as its contents"
                    onPointerDown={edge} onDoubleClick={() => view.setHeight(key, null)} />}
            </section>
        );
    };
    const leaf = (cell, { noBar }) => {
        if (!cell.panel) return <section className="block empty-cell" data-cell={cell.id} />;
        return block({ key: cell.panel, cellId: cell.id, names: [cell.panel], controls: cell.controls, resizable: cell.resize !== false && !noBar, body: panelOf(cell.panel), noBar });
    };
    const together = (cell, inner) => {
        const names = [...walk(cell)].filter(x => x.cell.panel).map(x => x.cell.panel);
        return block({ key: cell.id, cellId: cell.id, names, resizable: cell.resize !== false, body: inner });
    };
    // B30: a panel with nothing to show is left out; one the person closed too (View ▾ brings it back)
    const hidden = c => (!!c.panel && (p.nothing(c.panel) || (c.controls?.close !== false && view.closed(c.panel))))
        || (!!c.group?.together && view.closed(c.id));
    const maxCell = view.maximized && [...walk(layout)].find(x => x.cell.panel === view.maximized || x.cell.id === view.maximized)?.cell;
    const all = [...walk(layout)].filter(x => x.cell.panel || x.cell.group?.together)
        .filter(x => !x.cell.group || true).map(x => ({ key: x.cell.panel || x.cell.id, label: x.cell.panel ? nameOf(x.cell.panel) : [...walk(x.cell)].filter(y => y.cell.panel).map(y => nameOf(y.cell.panel)).join(' · '), may: x.cell.controls?.close !== false }));
    return (
        <main className="page">
            {designing
                ? <Designing page={page} saved={saved} store={store} panelOf={panelOf} p={p} model={model}
                    onSaved={(next, s) => { setPage(next); setSaved(s); setDesigning(false); p.usePanels(next.panels); p.say?.(s ? 'Saved for everyone' : 'Back to the original'); }}
                    onClose={() => { p.usePanels(page.panels); setDesigning(false); }} />
                : (
                    <>
                        <header>
                            <h1>{page.title}</h1>
                            {p.message && <p className={p.failed ? 'message failed' : 'message'} role="status">{p.message}{p.failed && <> <Ref id={p.messageId} /></>}</p>}
                            <span className="spacer" />
                            {p.dirty && (
                                <div className="changes" role="group" aria-label="Unsaved changes">
                                    <details>
                                        <summary>{p.pending().length} unsaved change{p.pending().length === 1 ? '' : 's'}</summary>
                                        <ul>{p.pending().map((x, i) => <li key={i}>{x}</li>)}</ul>
                                    </details>
                                    <button className="quiet" onClick={p.discard}>Discard</button>
                                    <button onClick={p.save} disabled={p.busy}>Save</button>
                                </div>
                            )}
                            <ShareButton pageId={pageId ?? page.id ?? page.title} record={shownRecord} />
                            {tryRoles && <RoleSwitch model={model} roles={roles} dirty={p.dirty} onChange={setRoles} />}
                            <details className="view-menu">
                                <summary title="The panels of this page: on or off">View ▾</summary>
                                <div className="vm" role="menu" aria-label="View">
                                    <b>Panels</b>
                                    {all.map(x => (
                                        <label key={x.key}><input type="checkbox" checked={!view.closed(x.key)} disabled={!x.may}
                                            onChange={e => e.target.checked ? view.reopen(x.key) : view.close(x.key)} /> {x.label}</label>
                                    ))}
                                    <button disabled={!mine && !view.any} onClick={e => { e.currentTarget.closest('details').removeAttribute('open'); keep(base); view.reset(); }}>Reset layout</button>
                                    {canDesign && <><b>Everyone&rsquo;s layout</b><button onClick={() => setDesigning(true)}>Design this page…</button></>}
                                </div>
                            </details>
                        </header>
                        {maxCell
                            ? (maxCell.panel ? leaf(maxCell, {}) : together(maxCell, <Layout cell={{ ...maxCell, group: { ...maxCell.group, together: false } }} leaf={leaf} hidden={hidden} />))
                            : <Layout cell={layout} leaf={leaf} hidden={hidden} together={together}
                                narrow={c => { const k = c.panel || (c.group?.together ? c.id : null); return !!k && (view.folded(k) || (view.autoHidden(k) && !view.peeking(k))); }}
                                onResize={(id, j, d) => keep(resize(latest.current, id, j, d))}
                                onSwap={(a, b) => keep(swap(latest.current, a, b))} />}
                    </>
                )}
        </main>
    );
}

// This sample has no sign-in: whose roles the page is used with, to try what each may change (the model's roles).
function RoleSwitch({ model, roles, dirty, onChange }) {
    const all = [...new Set(Object.values(model.entities).flatMap(e => e.operations.flatMap(o => o.roles)).map(r => String(r).replace(/^\{\{role:(.*)\}\}$/, '$1')))].sort();
    return (
        <label className="acting">Acting as{' '}
            <select aria-label="Acting as" value={roles[0] ?? ''} onChange={e => (!dirty || confirm('Your unsaved changes will be lost. Go on?')) && onChange(e.target.value ? [e.target.value] : [])}>
                <option value="">every role</option>
                {all.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
        </label>
    );
}

// The page's own layout and panels being designed: its draft drawn with the designer's cells, then saved for everyone.
// A panel edited is drawn live from its draft while the page's check finds no problem with it.
function Designing({ page, saved, store, panelOf, p, model, onSaved, onClose }) {
    const [panels, setPanels] = useState(page.panels);
    const [editing, setEditing] = useState(null);
    const d = useDesigner(page.layout, Object.keys(panels));
    // a check that fails (a registered type's own check, say) is a problem to show, not a crash that loses the design
    const problems = useMemo(() => {
        try { return checkPage({ ...page, layout: d.draft, panels }, model, p.sample()); }
        catch (error) { console.error('[pages] the page check failed:', error); return [`the page check failed: ${error.message}`]; }
    }, [panels, d.draft]); // eslint-disable-line
    const shown = useMemo(() => {                       // the panels drawn: each as edited, unless it has a problem
        const bad = n => problems.some(x => x.startsWith(`${n}: `));
        const x = Object.fromEntries(Object.entries(panels).map(([n, x]) => [n, bad(n) && page.panels[n] ? page.panels[n] : x]).filter(([n]) => !bad(n) || page.panels[n]));
        p.preview(x);
        return x;
    }, [panels, problems]); // eslint-disable-line
    // the panel editor follows the selection: another panel clicked, its panel edited; a group or an empty one, its options
    useEffect(() => {
        if (!editing || !d.selected) return;
        const c = T.find(d.draft, d.selected)?.cell;
        setEditing(c?.panel || null);
    }, [d.selected]); // eslint-disable-line
    const dirty = d.dirty || JSON.stringify(panels) !== JSON.stringify(page.panels);
    const leaf = cell => <DesignLeaf d={d} cell={cell} panels={panels}>{cell.panel && shown[cell.panel] ? panelOf(cell.panel, shown) : cell.panel ? <p className="empty">Not drawn: see its problems.</p> : null}</DesignLeaf>;
    async function save() {
        const r = await store.save(d.draft, panels);
        if (r.problems) return d.say(`Not saved: ${r.problems.join('; ')}`, true);
        onSaved(r.page, true);
    }
    async function reset() {
        if (!confirm('Back to the original page, for everyone?')) return;
        const r = await store.reset();
        onSaved(r.page, false);
    }
    function newPanel() {
        const shape = p.shape(), from = Object.keys(shape)[0], entity = Object.keys(model.entities)[0];
        let n = 1; while (panels[`panel-${n}`]) n++;
        const name = `panel-${n}`;
        setPanels({ ...panels, [name]: { title: `New panel ${n}`, type: 'List', entity, from, select: [] } });
        d.know(name);
        if (d.change(t => T.dock(t, name, d.selected ?? t.id, 'bottom'), `New panel ${n} added: choose what it shows`)) setEditing(name);
    }
    const spec = editing && panels[editing];
    return (
        <>
            <h1>{page.title}</h1>
            <DesignBar d={d} panels={panels} saved={saved} dirty={dirty} onSave={save} onReset={reset} onNewPanel={newPanel}
                onClose={() => (!dirty || confirm('Discard your changes?')) && onClose()} />
            <div className={`design-area${(d.selected && !d.moving) || spec ? ' with-options' : ''}`} onClick={() => { d.select(null); setEditing(null); }}>
                <div className="design-page">
                    <Layout cell={d.draft} leaf={leaf} selected={d.selected}
                        onResizeStart={d.resizeStart} onResize={d.resize} onSwap={(a, b) => d.change(t => swap(t, a, b), 'Changed places')} />
                </div>
                {spec
                    ? <PanelBoundary name="the panel editor"><PanelEditor name={editing} spec={spec} page={page} model={model} shape={p.shape()} panels={panels}
                        onPick={n => { const c = [...walk(d.draft)].find(x => x.cell.panel === n)?.cell; if (c) d.select(c.id); setEditing(n); }}
                        may={problems.some(x => x.startsWith(`${editing}: `)) ? null : p.view(editing).may}
                        problems={problems.filter(x => x.startsWith(`${editing}: `) || x.endsWith(` ${editing}`))}
                        onChange={(next, said) => { setPanels({ ...panels, [editing]: Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) }); if (said) d.say(said); }}
                        onClose={() => setEditing(null)} /></PanelBoundary>
                    : <CellOptions d={d} panels={panels} onEditPanel={setEditing} />}
            </div>
        </>
    );
}
