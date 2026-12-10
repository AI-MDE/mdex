// An application on the MDE runtime, drawn by the framework with no page written (mde specs/design/framework/
// pages-by-convention.md):
//   - the runtime's model (GET /model) and the application's UI definition (GET /meta/ui: specs/design/ui.json, runtime
//     schema ui.schema.json: its style, its navigation per role, its pages, its overrides of the profiles);
//   - a dashboard for each designed dashboard (DashboardPages), a profile page for each main entity (ProfilePages);
//   - the person's roles (GET /auth/me), and the runtime's API as the source.
// The menu is the role's in ui.json's `navigation` (its `menu`, its `landing` first), else the role's dashboards
// then the profiles it may read; ?page=<id> is the one shown. It is a panel on the left (as HR-Prototype's): the
// application's name, the person (their initial, name and role; Sign out, or with no logins the role to act as), then
// the pages, each with its icon or initial. « folds it to a rail of icons, kept in this browser; on a narrow screen it
// is a strip across the top. An application's frontend is
//
//   createRoot(root).render(<RuntimeApp />)
//
// `pages` gives pages of its own, by id, over the framework's; `headers` say who is calling when there are no
// logins (AUTH_MODE=none: { 'x-role': '<role>' }).
import { useEffect, useMemo, useState } from 'react';
import { PageCatalog } from '@ai-mde/runtime/catalog';
import { Page } from './Page.jsx';
import { Navigation } from './Navigation.js';
import { RuntimeModel } from '../runtime/RuntimeModel.js';
import { templatePages } from '../runtime/templates.js';
import { RuntimeSource } from '../runtime/RuntimeSource.js';
import { Extensions } from '../extensions.js';
import { newCorrelationId, correlationOf } from '../correlation.js';
import { Ref } from './Ref.jsx';
import './UseCaseGuide.jsx';   // the framework's own page: "How do I…", the use cases as a guide

// One call to the runtime, as part of an action (its correlation ID: src/correlation.js); a refusal keeps the runtime's ID.
async function json(path, headers, correlationId = newCorrelationId()) {
    const r = await fetch(path, { credentials: 'include', headers: { Accept: 'application/json', ...headers, 'X-Correlation-Id': correlationId } });
    if (!r.ok) {
        const answer = await r.json().catch(() => ({}));
        throw Object.assign(new Error(`${path}: ${r.status}`), { status: r.status, correlationId: answer.correlationId ?? r.headers.get('X-Correlation-Id') ?? correlationId });
    }
    return r.json();
}

// ui.json's style as the page's CSS variables: an accent colour, and a density.
// The menu panel folded to a rail: the person's choice, in this browser
const RAIL = 'mde.pages.menu.rail';
const railKept = () => { try { return localStorage.getItem(RAIL) === '1'; } catch { return false; } };
const initialOf = text => (String(text ?? '').trim()[0] ?? '?').toUpperCase();
// Every role of the model (its operations'), and the super-user's: those one may act as with no logins
const rolesOf = (model, superUserRole) => [...new Set([...Object.values(model.entities).flatMap(e => e.operations.flatMap(o => o.roles)), ...(superUserRole ? [superUserRole] : [])])].filter(r => r !== '*').sort();

/** The menu panel: the application, the person, the pages. */
function SidePanel({ app, me, roles, noLogins, allRoles, menu, shown, go, href, origin, headers }) {
    const [rail, setRail] = useState(railKept);
    const fold = () => { const next = !rail; setRail(next); try { localStorage.setItem(RAIL, next ? '1' : '0'); } catch { /* kept for this visit only */ } };
    const name = me?.name || roles[0] || 'User', role = roles.join(', ');
    const actAs = r => { const q = new URLSearchParams(location.search); q.set('role', r); location.search = `?${q}`; };
    const signOut = async () => {
        await fetch(`${origin}/auth/logout`, { method: 'POST', credentials: 'include', headers: { Accept: 'application/json', ...headers, 'X-Correlation-Id': newCorrelationId() } }).catch(() => {});
        location.reload();
    };
    return (
        <aside className={`runtime-side${rail ? ' rail' : ''}`} aria-label="Menu">
            <div className="side-top">
                {app && <span className="side-app">{app}</span>}
                <button type="button" className="side-fold" onClick={fold} aria-expanded={!rail}
                    aria-label={rail ? 'Expand the menu' : 'Collapse the menu'} title={rail ? 'Expand the menu' : 'Collapse the menu'}>{rail ? '»' : '«'}</button>
            </div>
            <div className="side-user" title={`${name}${role ? ` (${role})` : ''}`}>
                <span className="avatar" aria-hidden="true">{initialOf(name)}</span>
                <span className="who"><b>{name}</b>{role && <small>{role}</small>}</span>
            </div>
            {noLogins
                ? <label className="side-act"><span>Act as</span><select value={roles[0] ?? ''} onChange={e => actAs(e.target.value)}>{allRoles.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
                : <button type="button" className="side-out" onClick={signOut} title="Sign out"><span className="ico" aria-hidden="true">↪</span><span className="lbl">Sign out</span></button>}
            <nav className="runtime-menu" aria-label="Pages">
                {menu.map(([pid, p]) => (
                    <a key={pid} href={href(pid)} title={p.title} aria-current={pid === shown ? 'page' : undefined} className={pid === shown ? 'chosen' : undefined}
                        onClick={e => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go(pid); }}>
                        <span className="ico" aria-hidden="true">{p.icon ?? initialOf(p.title)}</span><span className="lbl">{p.title}</span>
                    </a>
                ))}
            </nav>
        </aside>
    );
}

const styleOf = (style = {}) => ({
    ...(style.accent ? { '--accent': style.accent } : {}),
    ...(style.density === 'compact' ? { '--gap': '.35rem', fontSize: '14px' } : {}),
});

export function RuntimeApp({ origin = '', headers: given, pages: own = {}, authorize = null }) {
    // With no logins (AUTH_MODE=none) the caller names its role: ?role=<role> in the address, sent as x-role.
    const headers = useMemo(() => given ?? (new URLSearchParams(location.search).get('role') ? { 'x-role': new URLSearchParams(location.search).get('role') } : {}), [given]);
    const [state, setState] = useState({ model: null, ui: {}, catalog: null, roles: [], me: null, app: '', design: false, superUserRole: null, error: '', errorId: null });
    const [id, setId] = useState(() => new URLSearchParams(location.search).get('page'));
    // Each arrival by a link, the menu, or back and forward: the page is drawn again from the address (its record).
    const [visit, setVisit] = useState(0);
    const [current] = useState(() => ({ page: new URLSearchParams(location.search).get('page') }));   // the page the address names now

    useEffect(() => {
        let gone = false;
        // The UI definition (GET /meta/ui, runtime schema ui.schema.json) and its page catalog (GET /meta/ui/catalog).
        // the application's load: one action, its calls under one ID
        const id = newCorrelationId();
        Promise.all([json(`${origin}/model`, headers, id), json(`${origin}/meta/ui`, headers, id).catch(() => ({})), json(`${origin}/meta/ui/catalog`, headers, id).catch(() => ({})), json(`${origin}/auth/me`, headers, id).catch(() => null), json(`${origin}/meta`, headers, id).catch(() => ({}))])
            .then(([runtime, ui, catalog, me, meta]) => !gone && setState({
                model: RuntimeModel.from(runtime), ui, me, app: meta.application ?? '',
                // Whether this application lets its pages be designed and saved for everyone (anyone signed in).
                design: !!meta.design,
                // The role that passes every authorization check (AUTH_SUPER_USER_ROLE), when there is one.
                superUserRole: meta.superUserRole ?? null,
                // The page catalog (the yellow pages): every page and what it does; a link is resolved through it.
                catalog: new PageCatalog(catalog.pages ?? []),
                roles: me?.roles?.length ? me.roles : headers['x-role'] ? [headers['x-role']] : [], error: '',
            }))
            .catch(e => !gone && setState(s => ({ ...s, error: e.status === 401 ? 'Log in to continue.' : e.message, errorId: e.status === 401 ? null : correlationOf(e) })));
        return () => { gone = true; };
    }, [origin]); // eslint-disable-line

    const { model, roles, ui, catalog } = state;
    // A super-user passes every check: the pages show them everything, as for no roles at all (`acting`: the roles the
    // pages decide by). Their own navigation in ui.json, if any, still applies.
    const superUser = !!state.superUserRole && roles.some(r => String(r).toLowerCase() === state.superUserRole.toLowerCase());
    const acting = useMemo(() => (superUser ? [] : roles), [superUser, roles]);
    // Back and forward: the page the address names.
    useEffect(() => {
        // Within a page, back moves between its records (the page itself follows); to another page, the page is drawn again.
        const back = () => {
            const next = new URLSearchParams(location.search).get('page');
            if (next !== current.page) { current.page = next; setId(next); setVisit(v => v + 1); }
        };
        addEventListener('popstate', back);
        return () => removeEventListener('popstate', back);
    }, []);
    // The pages from the templates (Extensions … templates: the built-in dashboards and profiles first, then the
    // application's), its own written pages over them, and its own components (Extensions … pages), each as its
    // designer saved it for everyone when it has been (ui.json's layouts): its layout and panels.
    const custom = useMemo(() => Object.fromEntries(Extensions.shared.pages().map(p => [p.id, { ...p, custom: true, pattern: 'custom' }])), []);
    const base = useMemo(() => (model ? { ...templatePages(model, ui), ...own, ...custom } : {}), [model, ui, own, custom]);
    const withSaved = (page, saved) => (saved ? { ...page, layout: saved.layout, panels: { ...page.panels, ...(saved.panels ?? {}) } } : page);
    const pages = useMemo(() => Object.fromEntries(Object.entries(base).map(([id, page]) => [id, withSaved(page, ui.layouts?.[id])])), [base, ui.layouts]);
    // The designer's store for a page: its layout saved for everyone in ui.json (PUT /meta/ui/layouts/<page>), or removed.
    const storeFor = pageId => {
        const change = async (method, body) => {
            const r = await fetch(`${origin}/meta/ui/layouts/${pageId}`, { method, credentials: 'include',
                headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers, 'X-Correlation-Id': newCorrelationId() }, ...(body ? { body: JSON.stringify(body) } : {}) });
            const answer = await r.json().catch(() => ({}));
            const ref = answer.correlationId ?? r.headers.get('X-Correlation-Id');
            if (!r.ok) return { problems: (answer.problems ?? [answer.message ?? `${r.status}`]).map(p => (ref ? `${p} (ref ${ref})` : p)) };
            setState(s => {
                const layouts = { ...(s.ui.layouts ?? {}) };
                if (answer.layout) layouts[pageId] = answer.layout; else delete layouts[pageId];
                return { ...s, ui: { ...s.ui, layouts } };
            });
            return { page: withSaved(base[pageId], answer.layout) };   // the page as it now is, for the designer
        };
        return { save: (layout, panels) => change('PUT', { layout, panels }), reset: () => change('DELETE') };
    };

    // Whether the person may see a page: a dashboard is for its roles; a profile for those who may read its list.
    const allowed = useMemo(() => {
        const ops = model ? Object.values(model.entities).flatMap(e => e.operations) : [];
        return p => {
            if (!acting.length) return true;
            if (p.custom || p.pattern === 'dashboard') return !p.roles?.length || p.roles.some(r => acting.includes(r));
            const op = ops.find(o => o.id === Object.values(p.panels)[0]?.operations?.[0]);
            return !op || op.roles.includes('*') || op.roles.some(r => acting.includes(r));
        };
    }, [model, acting]);
    // The menu: the role's navigation in ui.json (its landing first, then its menu), else its dashboards, then its profiles.
    const menu = useMemo(() => {
        const nav = roles.map(r => ui.navigation?.[r]).find(Boolean);
        const ids = nav ? [...new Set([nav.landing, ...(nav.menu ?? [])].filter(Boolean))]
            : [...Object.keys(pages).filter(k => pages[k].pattern === 'dashboard'), ...Object.keys(pages).filter(k => pages[k].pattern !== 'dashboard')];
        // the framework's own pages (How do I…) close every menu, whatever the role's navigation lists
        const own = Object.keys(pages).filter(k => pages[k].builtIn && !ids.includes(k));
        return [...ids, ...own].filter(k => pages[k] && allowed(pages[k])).map(k => [k, pages[k]]);
    }, [pages, ui, roles, allowed]);
    const shown = pages[id] && allowed(pages[id]) ? id : menu[0]?.[0];
    const source = useMemo(() => (shown && !pages[shown]?.custom ? RuntimeSource.forPage(pages[shown], { origin, headers }) : null), [shown, pages, origin]); // eslint-disable-line

    if (state.error) return <p role="alert" className="error">{state.error} <Ref id={state.errorId} /></p>;
    if (!model) return <p className="busy">Loading…</p>;
    // No one signed in and no role named: the model's roles to act as (development, AUTH_MODE=none).
    if (!roles.length) {
        const all = rolesOf(model, state.superUserRole);
        return (
            <div className="runtime-roles">
                <h1>Act as</h1>
                {all.length ? <ul>{all.map(r => <li key={r}><a href={`?role=${encodeURIComponent(r)}`}>{r}</a></li>)}</ul> : <p><a href="?role=user">Continue</a></p>}
            </div>
        );
    }
    // The address of a page, with the record it chooses; the role named in it (no logins) is kept.
    const addressOf = (next, query = {}) => {
        const q = new URLSearchParams();
        const role = new URLSearchParams(location.search).get('role');
        if (role) q.set('role', role);
        q.set('page', next);
        for (const [k, v] of Object.entries(query)) q.set(k, v);
        return `?${q}`;
    };
    const go = (next, query = {}) => {
        current.page = next;
        history.pushState(null, '', addressOf(next, query));
        setId(next);
        setVisit(v => v + 1);
    };
    // A link names an entity and a function, never a page: the catalog says which page performs it for these roles.
    const navigation = {
        href: link => { const r = catalog?.resolve(link, acting); return r && pages[r.page] ? addressOf(r.page, r.query) : null; },
        open: link => { const r = catalog?.resolve(link, acting); if (!r || !pages[r.page]) return false; go(r.page, r.query); return true; },
    };
    return (
        <div className="runtime-app" style={styleOf(ui.style)}>
            <SidePanel app={state.app} me={state.me} roles={roles} noLogins={!!headers['x-role']} allRoles={headers['x-role'] ? rolesOf(model, state.superUserRole) : []}
                menu={menu.map(([k, p]) => [k, { ...p, icon: p.icon ?? ui.pages?.[k]?.icon }])} shown={shown} go={go} href={addressOf} origin={origin} headers={headers} />
            <div className="runtime-main">
            <Navigation.Provider value={navigation}>
                {shown && pages[shown].custom ? (() => { const Own = pages[shown].Component; return <div className="custom-page" key={`${shown}:${visit}`}><Own model={model} roles={acting} origin={origin} headers={headers} navigation={navigation} /></div>; })()
                    : shown ? <Page key={`${shown}:${visit}`} page={pages[shown]} model={model} source={source} roles={acting} authorize={authorize}
                    canDesign={state.design} store={state.design ? storeFor(shown) : undefined} saved={!!ui.layouts?.[shown]} /> : <p>There is no page for your roles.</p>}
            </Navigation.Provider>
            </div>
        </div>
    );
}
