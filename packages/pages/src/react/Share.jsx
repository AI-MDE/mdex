// The Share component (mde specs/design/framework/share-component.md): from any page, a person leaves a note (a thread
// others reply to, which can also go to the project's AI), sends a message to team members, or shares this page or
// record (a message with its link). The Share button sits in the page's header, beside Save; a count beside it opens
// the page's threads; a small numbered marker sits on each anchored element; a record's threads show under its details
// (RecordThreads, in the Detail panel). The data calls are src/share.js's (the runtime) or src/localNotes.js's (no
// logins: notes only, kept in this browser); RuntimeApp provides them (ShareContext). With no provider (a page drawn
// outside the runtime) nothing of it shows.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Anchor } from '../anchor.js';
import { Ref } from './Ref.jsx';
import { correlationOf } from '../correlation.js';

/** { client, settings, me, unread, refreshUnread, dock }, from RuntimeApp; null: no Share component here. `dock`: the panel
 *  beside the page the notes are shown in ({ element, open(bool) }); none: they float over the page. */
export const ShareContext = createContext(null);
export const useShare = () => useContext(ShareContext);

/** Which panel of the Share button is open. */
const Panel = { Menu: 'menu', Note: 'note', Message: 'message', Share: 'share' };
/** Where a new note goes. */
const Where = { Page: 'page', Record: 'record', Element: 'element' };

const when = iso => { try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };
const failure = e => ({ text: e.message, ref: correlationOf(e) });
/** The page's address as it is now (its chosen record, its filters), without the role named with no logins. */
const addressNow = () => { const q = new URLSearchParams(location.search); q.delete('role'); return `?${q}`; };

/** A screenshot of this tab (the browser asks the person first); null when they say no or it can't. */
async function captureScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("This browser can't take a screenshot");
    let stream;
    try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true }); }
    catch (e) { if (e?.name === 'NotAllowedError') return null; throw e; }
    try {
        const video = document.createElement('video');
        video.srcObject = stream; video.muted = true;
        await video.play();
        await new Promise(r => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(() => r()) : setTimeout(r, 150)));
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        return canvas.toDataURL('image/png');
    } finally { stream.getTracks().forEach(t => t.stop()); }
}

/**
 * The Share button and the count of the page's threads, for a page's header. `pageId`: the page (its notes);
 * `record`: the record it shows, when one is chosen ({ entity, id, label }).
 */
export function ShareButton({ pageId, record = null }) {
    const share = useShare();
    const [open, setOpen] = useState(null);
    const [threads, setThreads] = useState([]);
    const [listing, setListing] = useState(false);
    const [resolved, setResolved] = useState(false);
    const [picking, setPicking] = useState(false);
    const [element, setElement] = useState(null);         // the element pointed at, for the note being written
    const [focus, setFocus] = useState(null);             // a thread opened from its marker
    const [error, setError] = useState(null);
    const s = share?.settings;
    const load = useCallback(() => {
        if (!share || !s?.annotations) return;
        share.client.onPage(pageId, { resolved }).then(setThreads, e => setError(failure(e)));
    }, [share, s?.annotations, pageId, resolved]);
    useEffect(load, [load]);
    // The notes' list takes the dock beside the page while it is open (RuntimeApp), so the page makes room for it.
    const dock = share?.dock;
    useEffect(() => { dock?.open(listing && !picking); }, [listing, picking, dock?.open]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => dock?.open(false), [dock?.open]);           // eslint-disable-line react-hooks/exhaustive-deps
    if (!share || !s || !(s.annotations || s.messaging || s.sharing)) return null;
    const changed = thread => { setThreads(ts => (thread ? ts.map(t => (t.id === thread.id ? thread : t)) : ts)); load(); };

    if (picking) return <Picker onPick={el => { setPicking(false); setElement(Anchor.describe(el)); setOpen(Panel.Note); }} onCancel={() => { setPicking(false); setOpen(Panel.Note); }} />;
    return (
        <span className="share" data-share-ui>
            {s.annotations && threads.length > 0 && (
                <button type="button" className="share-count quiet" aria-expanded={listing} title="The notes on this page" onClick={() => setListing(!listing)}>
                    💬 {threads.length}
                </button>
            )}
            <button type="button" className="share-button" aria-haspopup="true" aria-expanded={!!open} onClick={() => setOpen(open ? null : Panel.Menu)}>Share</button>
            {error && <span className="error" role="alert">{error.text} <Ref id={error.ref} /></span>}
            {open && (
                <div className="share-panel" role="dialog" aria-label="Share">
                    {open === Panel.Menu && (
                        <div className="share-menu">
                            {s.annotations && <button type="button" onClick={() => setOpen(Panel.Note)}><b>Note</b><small>A note on this page, a part of it or this record</small></button>}
                            {s.messaging && <button type="button" onClick={() => setOpen(Panel.Message)}><b>Message</b><small>To a team member</small></button>}
                            {s.sharing && <button type="button" onClick={() => setOpen(Panel.Share)}><b>Share</b><small>This page or this record, with a team member</small></button>}
                        </div>
                    )}
                    {open === Panel.Note && <NoteForm pageId={pageId} record={record} element={element} onPoint={() => { setOpen(null); setPicking(true); }}
                        onDone={thread => { setOpen(null); setElement(null); if (thread) { setListing(true); load(); } }} onCancel={() => { setOpen(null); setElement(null); }} />}
                    {open === Panel.Message && <MessageForm pageId={pageId} record={record} onDone={() => setOpen(null)} />}
                    {open === Panel.Share && <ShareForm pageId={pageId} record={record} onDone={() => setOpen(null)} />}
                </div>
            )}
            {s.annotations && <Markers threads={threads} onOpen={t => { setFocus(t.id); setListing(true); }} />}
            {listing && (() => {
                const panel = (
                <aside className={`share-threads${dock?.element ? ' docked' : ''}`} aria-label="Notes on this page" data-share-ui>
                    <header>
                        <strong>Notes on this page</strong>
                        <label className="quiet"><input type="checkbox" checked={resolved} onChange={e => setResolved(e.target.checked)} /> Resolved too</label>
                        <button type="button" className="quiet" aria-label="Close" onClick={() => { setListing(false); setFocus(null); }}>✕</button>
                    </header>
                    {threads.length === 0 && <p className="empty">No notes.</p>}
                    {threads.map((t, i) => <Thread key={t.id} thread={t} number={i + 1} focused={focus === t.id} onChange={changed} />)}
                </aside>
                );
                return dock?.element ? createPortal(panel, dock.element) : panel;
            })()}
        </span>
    );
}

/** Point at something: the page dims, the element under the pointer stands out, a click picks it; Escape stops. */
function Picker({ onPick, onCancel }) {
    const [box, setBox] = useState(null);
    const said = useRef({ onPick, onCancel });          // the latest callbacks, without listening again on each drawing
    said.current = { onPick, onCancel };
    useEffect(() => {
        const target = e => { const el = e.target instanceof Element ? e.target : null; return el && !el.closest('[data-share-ui]') ? el : null; };
        const over = e => { const el = target(e); setBox(el ? el.getBoundingClientRect() : null); };
        const click = e => { const el = target(e); if (!el) return; e.preventDefault(); e.stopPropagation(); said.current.onPick(el); };
        const key = e => { if (e.key === 'Escape') { e.preventDefault(); said.current.onCancel(); } };
        document.body.classList.add('share-picking');
        addEventListener('mouseover', over, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
        return () => {
            document.body.classList.remove('share-picking');
            removeEventListener('mouseover', over, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true);
        };
    }, []);
    return (
        <span data-share-ui>
            <span className="share-pick-hint" role="status">Click the part of the page the note is about. <button type="button" className="quiet" onClick={onCancel}>Cancel (Esc)</button></span>
            {box ? <span className="share-pick-box" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} /> : <span className="share-pick-dim" />}
        </span>
    );
}

/** A new note: where it is, its text, a screenshot, private or shared. */
function NoteForm({ pageId, record, element, onPoint, onDone, onCancel }) {
    const { client, settings } = useShare();
    const [where, setWhere] = useState(element ? Where.Element : record ? Where.Record : Where.Page);
    const [text, setText] = useState('');
    const [shared, setShared] = useState(false);
    const [screenshot, setScreenshot] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const take = async () => { setError(null); try { setScreenshot(await captureScreen()); } catch (e) { setError(failure(e)); } };
    const save = async () => {
        setBusy(true); setError(null);
        try {
            const thread = await client.create({
                page: pageId, ...(where === Where.Record && record ? { entity: record.entity, id: record.id } : {}),
                ...(where === Where.Element && element ? { element } : {}), text, shared: !!settings.sharedNotes && shared, ...(screenshot ? { screenshot } : {}),
            });
            onDone(thread);
        } catch (e) { setError(failure(e)); setBusy(false); }
    };
    return (
        <form className="share-form" onSubmit={e => { e.preventDefault(); save(); }}>
            <h3>Note</h3>
            <fieldset>
                <legend>Where</legend>
                <label><input type="radio" name="where" checked={where === Where.Page} onChange={() => setWhere(Where.Page)} /> On the page</label>
                {record && <label><input type="radio" name="where" checked={where === Where.Record} onChange={() => setWhere(Where.Record)} /> On this record{record.label ? `: ${record.label}` : ''}</label>}
                <label><input type="radio" name="where" checked={where === Where.Element} disabled={!element} onChange={() => setWhere(Where.Element)} /> {element ? <>On <code>{element.tag}</code> {element.text ? `“${element.text.slice(0, 40)}”` : ''}</> : 'On a part of it'}</label>
                <button type="button" className="quiet" onClick={onPoint}>Point at something…</button>
            </fieldset>
            <textarea aria-label="The note" placeholder="Write the note" rows={4} value={text} onChange={e => setText(e.target.value)} autoFocus />
            {settings.logins && (
                <div className="share-shot">
                    {screenshot ? <><img src={screenshot} alt="The screenshot" /><button type="button" className="quiet" onClick={() => setScreenshot(null)}>Remove the screenshot</button></>
                        : <button type="button" className="quiet" onClick={take}>📷 With a screenshot</button>}
                </div>
            )}
            {settings.sharedNotes && (
                <fieldset>
                    <legend>Who sees it</legend>
                    <label><input type="radio" name="shared" checked={!shared} onChange={() => setShared(false)} /> Private: only me</label>
                    <label><input type="radio" name="shared" checked={shared} onChange={() => setShared(true)} /> Shared: everyone who may see this {where === Where.Record ? 'record' : 'page'}</label>
                </fieldset>
            )}
            {!settings.logins && <p className="why">Kept in this browser: there are no logins here.</p>}
            {error && <p className="error" role="alert">{error.text} <Ref id={error.ref} /></p>}
            <div className="actions">
                <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
                <button type="submit" disabled={busy || !text.trim()}>Save</button>
            </div>
        </form>
    );
}

/** Team members to send to: a search box over the application's people, those chosen as chips. */
function PeoplePicker({ chosen, setChosen }) {
    const { client } = useShare();
    const [q, setQ] = useState('');
    const [found, setFound] = useState([]);
    useEffect(() => {
        let gone = false;
        const t = setTimeout(() => client.people(q).then(p => !gone && setFound(p), () => !gone && setFound([])), 200);
        return () => { gone = true; clearTimeout(t); };
    }, [q, client]);
    const add = p => { if (!chosen.some(x => x.id === p.id)) setChosen([...chosen, p]); setQ(''); };
    const offered = found.filter(p => !chosen.some(x => x.id === p.id));
    return (
        <div className="share-people">
            <span className="chips">{chosen.map(p => <span key={p.id} className="chip">{p.name}<button type="button" aria-label={`Remove ${p.name}`} onClick={() => setChosen(chosen.filter(x => x.id !== p.id))}>×</button></span>)}</span>
            <input type="search" aria-label="To" placeholder="Search for a team member" value={q} onChange={e => setQ(e.target.value)} />
            {q && <ul role="listbox" aria-label="Team members">{offered.slice(0, 8).map(p => <li key={p.id}><button type="button" className="quiet" onClick={() => add(p)}>{p.name} <small>{p.roles.join(', ')}</small></button></li>)}
                {offered.length === 0 && <li className="empty">No one by that name.</li>}</ul>}
        </div>
    );
}

/** A message: to whom, about this page, this record or nothing, its text. */
function MessageForm({ pageId, record, onDone }) {
    const { client } = useShare();
    const [to, setTo] = useState([]);
    const [about, setAbout] = useState(record ? 'record' : 'page');
    const [text, setText] = useState('');
    const [state, setState] = useState({ busy: false, error: null, sent: false });
    const send = async () => {
        setState({ busy: true, error: null, sent: false });
        try {
            await client.send({ to: to.map(p => p.id), text, ...(about === 'record' && record ? { about: { entity: record.entity, id: record.id } } : about === 'page' ? { about: { page: pageId } } : {}),
                ...(about !== 'none' ? { link: addressNow() } : {}) });
            setState({ busy: false, error: null, sent: true });
            setTimeout(onDone, 900);
        } catch (e) { setState({ busy: false, error: failure(e), sent: false }); }
    };
    return (
        <form className="share-form" onSubmit={e => { e.preventDefault(); send(); }}>
            <h3>Message</h3>
            <label className="field">To</label>
            <PeoplePicker chosen={to} setChosen={setTo} />
            <label className="field">About
                <select value={about} onChange={e => setAbout(e.target.value)}>
                    <option value="page">This page</option>
                    {record && <option value="record">This record{record.label ? `: ${record.label}` : ''}</option>}
                    <option value="none">Nothing in particular</option>
                </select>
            </label>
            <textarea aria-label="The message" placeholder="Write the message" rows={4} value={text} onChange={e => setText(e.target.value)} />
            {state.error && <p className="error" role="alert">{state.error.text} <Ref id={state.error.ref} /></p>}
            {state.sent && <p className="message" role="status">Sent</p>}
            <div className="actions"><button type="button" className="quiet" onClick={onDone}>Cancel</button><button type="submit" disabled={state.busy || !to.length || !text.trim()}>Send</button></div>
        </form>
    );
}

/** A share: this page as it is now, or the record chosen, with team members; a note, optionally. */
function ShareForm({ pageId, record, onDone }) {
    const { client } = useShare();
    const [what, setWhat] = useState(record ? 'record' : 'page');
    const [to, setTo] = useState([]);
    const [text, setText] = useState('');
    const [state, setState] = useState({ busy: false, error: null, sent: false });
    const share = async () => {
        setState({ busy: true, error: null, sent: false });
        try {
            await client.send({ to: to.map(p => p.id), text, link: addressNow(), about: what === 'record' && record ? { entity: record.entity, id: record.id } : { page: pageId } });
            setState({ busy: false, error: null, sent: true });
            setTimeout(onDone, 900);
        } catch (e) { setState({ busy: false, error: failure(e), sent: false }); }
    };
    return (
        <form className="share-form" onSubmit={e => { e.preventDefault(); share(); }}>
            <h3>Share</h3>
            <fieldset>
                <legend>What</legend>
                <label><input type="radio" name="what" checked={what === 'page'} onChange={() => setWhat('page')} /> This page as it is now</label>
                {record && <label><input type="radio" name="what" checked={what === 'record'} onChange={() => setWhat('record')} /> This record{record.label ? `: ${record.label}` : ''}</label>}
            </fieldset>
            <label className="field">With</label>
            <PeoplePicker chosen={to} setChosen={setTo} />
            <textarea aria-label="A note" placeholder="A note (optional)" rows={3} value={text} onChange={e => setText(e.target.value)} />
            <p className="why">They see only what their own role allows.</p>
            {state.error && <p className="error" role="alert">{state.error.text} <Ref id={state.error.ref} /></p>}
            {state.sent && <p className="message" role="status">Shared</p>}
            <div className="actions"><button type="button" className="quiet" onClick={onDone}>Cancel</button><button type="submit" disabled={state.busy || !to.length}>Share</button></div>
        </form>
    );
}

/** One thread: its comments (author, time; one's own edited or deleted), a reply, resolve or reopen, shared or private, Send to the agent. */
export function Thread({ thread, number, focused = false, onChange }) {
    const { client, settings, me } = useShare();
    const [reply, setReply] = useState('');
    const [editing, setEditing] = useState(null);         // { n, text }
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const ref = useRef(null);
    useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: 'nearest' }); }, [focused]);
    const act = async fn => { setBusy(true); setError(null); try { onChange(await fn()); } catch (e) { setError(failure(e)); } setBusy(false); };
    const mine = c => c.author.id === me?.id;
    const detached = thread.element && !Anchor.find(thread.element);
    const resolved = thread.status === 'resolved';
    return (
        <article ref={ref} className={`share-thread${focused ? ' focused' : ''}${resolved ? ' resolved' : ''}`}>
            <header>
                {number && <span className="share-marker static">{number}</span>}
                <small>{thread.entity ? `On the record` : thread.element ? <>On <code>{thread.element.tag}</code>{detached ? ' (detached: no longer on the page)' : ''}</> : 'On the page'}
                    {' · '}{thread.shared ? 'Shared' : 'Private'}{resolved ? ' · Resolved' : ''}</small>
            </header>
            {thread.screenshot && client.screenshotUrl(thread.id) && <a href={client.screenshotUrl(thread.id)} target="_blank" rel="noreferrer"><img className="share-thumb" src={client.screenshotUrl(thread.id)} alt="The screenshot" /></a>}
            <ol className="share-comments">
                {thread.comments.map(c => (
                    <li key={c.n}>
                        <span className="who"><b>{c.author.name}</b> <small>{when(c.createdAt)}{c.updatedAt ? ' (edited)' : ''}</small></span>
                        {editing?.n === c.n
                            ? <form onSubmit={e => { e.preventDefault(); act(() => client.editComment(thread.id, c.n, editing.text)).then(() => setEditing(null)); }}>
                                <textarea aria-label="Edit the comment" rows={2} value={editing.text} onChange={e => setEditing({ n: c.n, text: e.target.value })} />
                                <button type="button" className="quiet" onClick={() => setEditing(null)}>Cancel</button><button type="submit" disabled={busy || !editing.text.trim()}>Save</button>
                            </form>
                            : <p>{c.text}</p>}
                        {mine(c) && editing?.n !== c.n && <span className="own">
                            <button type="button" className="quiet" onClick={() => setEditing({ n: c.n, text: c.text })}>Edit</button>
                            <button type="button" className="quiet" onClick={() => (c.n !== thread.comments[0].n || confirm('Deleting the first comment deletes the whole note. Go on?')) && act(() => client.deleteComment(thread.id, c.n))}>Delete</button>
                        </span>}
                    </li>
                ))}
            </ol>
            {thread.agent && !thread.agent.answeredAt && <p className="why">With the AI: its answer will come here.</p>}
            <form className="share-reply" onSubmit={e => { e.preventDefault(); act(() => client.reply(thread.id, reply)).then(() => setReply('')); }}>
                <input aria-label="Reply" placeholder="Reply" value={reply} onChange={e => setReply(e.target.value)} />
                <button type="submit" disabled={busy || !reply.trim()}>Reply</button>
            </form>
            <div className="actions">
                <button type="button" className="quiet" disabled={busy} onClick={() => act(() => client.update(thread.id, { status: resolved ? 'open' : 'resolved' }))}>{resolved ? 'Reopen' : 'Resolve'}</button>
                {settings.sharedNotes && thread.author.id === me?.id && <button type="button" className="quiet" disabled={busy} onClick={() => act(() => client.update(thread.id, { shared: !thread.shared }))}>{thread.shared ? 'Make it private' : 'Share it'}</button>}
                {settings.agent && (!thread.agent || thread.agent.answeredAt) && <button type="button" className="quiet" disabled={busy} title="Hand this note to the project's AI as a request" onClick={() => act(() => client.sendToAgent(thread.id))}>Send to the agent</button>}
            </div>
            {error && <p className="error" role="alert">{error.text} <Ref id={error.ref} /></p>}
        </article>
    );
}

/** A small numbered marker on each anchored element still on the page; follows it as the page scrolls or changes. */
function Markers({ threads, onOpen }) {
    const [, tick] = useState(0);
    useEffect(() => {
        const again = () => tick(x => x + 1);
        addEventListener('scroll', again, true); addEventListener('resize', again);
        const every = setInterval(again, 1000);          // the page redraws (a panel opened, a row read)
        return () => { removeEventListener('scroll', again, true); removeEventListener('resize', again); clearInterval(every); };
    }, []);
    const placed = useMemo(() => threads.map((t, i) => ({ t, i, el: t.element ? Anchor.find(t.element) : null })), [threads, tick]); // eslint-disable-line
    return placed.filter(x => x.el).map(({ t, i, el }) => {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) return null;
        return <button key={t.id} type="button" className="share-marker" data-share-ui style={{ left: r.right - 10, top: r.top - 10 }}
            title={t.comments[0]?.text} aria-label={`Note ${i + 1}`} onClick={() => onOpen(t)}>{i + 1}</button>;
    });
}

/** A record's threads, under its details (the Detail panel). Nothing when there are none, or no Share component. */
export function RecordThreads({ entity, id }) {
    const share = useShare();
    const [threads, setThreads] = useState([]);
    const load = useCallback(() => {
        if (!share?.settings?.annotations || !entity || id == null) return;
        share.client.onRecord(entity, String(id)).then(setThreads, () => setThreads([]));
    }, [share, entity, id]);
    useEffect(load, [load]);
    if (!threads.length) return null;
    return (
        <section className="share-record" aria-label="Notes on this record" data-share-ui>
            <h4>Notes ({threads.length})</h4>
            {threads.map(t => <Thread key={t.id} thread={t} onChange={load} />)}
        </section>
    );
}
