// "How do I…": the application's use cases as a guide beside its pages (mde specs/architecture/ui-page-flow.md). The
// use cases the person's roles take part in; one chosen shows its goal, its steps, each with a link to the page that
// does it (through the page catalog, for this person: no link when no page does it for them), its alternatives and
// its outcome. The person does each step on the page itself: nothing here runs anything. A page of the framework's
// own, in every application's menu when it has use cases.
import { useEffect, useMemo, useState } from 'react';
import { Extensions } from '../extensions.js';
import { isFor, stepsOf } from '../useCases.js';

export function UseCaseGuide({ model, roles, origin = '', headers = {}, navigation }) {
    const [all, setAll] = useState(null);
    const [error, setError] = useState(null);
    const [chosen, setChosen] = useState(null);
    useEffect(() => {
        fetch(`${origin}/use-cases`, { credentials: 'include', headers })
            .then(r => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
            .then(m => setAll(Object.values(m ?? {}).filter(u => u?.title || u?.name)), e => setError(e.message));
    }, [origin]); // eslint-disable-line react-hooks/exhaustive-deps
    const titles = useMemo(() => Object.fromEntries(Object.entries(model?.entities ?? {}).map(([k, e]) => [k, e.name ?? k])), [model]);
    const mine = useMemo(() => (all ?? []).filter(u => isFor(u, roles)).sort((a, b) => String(a.title ?? a.name).localeCompare(String(b.title ?? b.name))), [all, roles]);
    const uc = mine.find(u => (u.name ?? u.title) === chosen) ?? mine[0];

    if (error) return <p className="error" role="alert">The use cases could not be read ({error}).</p>;
    if (!all) return <p className="busy">Loading…</p>;
    if (!mine.length) return <div className="guide"><h1>How do I…</h1><p className="empty">No use case names your role as an actor.</p></div>;
    const steps = stepsOf(uc, titles);
    const link = l => {
        const href = navigation?.href?.({ entity: l.entity, function: l.function });
        return href
            ? <a key={`${l.entity}:${l.function}`} className="guide-link" href={href} onClick={e => { if (navigation.open({ entity: l.entity, function: l.function })) e.preventDefault(); }}>{l.label} →</a>
            : null;
    };
    return (
        <div className="guide">
            <nav className="guide-list" aria-label="Use cases">
                <h1>How do I…</h1>
                <ul>{mine.map(u => {
                    const key = u.name ?? u.title;
                    return <li key={key}><button className={`quiet${u === uc ? ' chosen' : ''}`} aria-current={u === uc ? 'true' : undefined} onClick={() => setChosen(key)}>{u.title ?? u.name}</button></li>;
                })}</ul>
            </nav>
            <article className="guide-case">
                <h2>{uc.title ?? uc.name}</h2>
                {uc.goal && <p className="guide-goal">{uc.goal}</p>}
                {uc.actors?.length > 0 && <p className="muted">{uc.actors.join(', ')}</p>}
                {uc.preconditions?.length > 0 && <><h3>Before you start</h3><ul>{uc.preconditions.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
                <h3>Steps</h3>
                <ol className="guide-steps">{steps.map(s => (
                    <li key={s.n}>
                        <span className={s.wait ? 'guide-wait' : undefined}>{s.text}</span>
                        {s.links.length > 0 && <span className="guide-links">{s.links.map(link)}</span>}
                    </li>
                ))}</ol>
                {uc.alternatives?.length > 0 && <><h3>If things go differently</h3><ul>{uc.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
                {uc.outcome && <><h3>When it's done</h3><p>{uc.outcome}</p></>}
            </article>
        </div>
    );
}

// In every application's menu (RuntimeApp adds the framework's own pages after the role's), for every role.
if (!Extensions.shared.pages().some(p => p.id === 'how-do-i'))   // once, even when the module is loaded again (a reload in development)
    Extensions.shared.add({ pages: [{ id: 'how-do-i', title: 'How do I…', icon: '?', builtIn: true, Component: UseCaseGuide }] });
