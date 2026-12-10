// Messages (mde specs/design/framework/share-component.md): the person's inbox, what was sent to them, newest first,
// and what they sent. Opening a received one marks it read; its link opens the page or record it is about, as far as
// the person's own role allows. A page of the framework's own, like "How do I…", in every menu when the application
// has messaging or sharing; the menu shows the number unread (RuntimeApp).
import { useEffect, useState } from 'react';
import { Extensions } from '../extensions.js';
import { useShare } from './Share.jsx';
import { Ref } from './Ref.jsx';
import { correlationOf } from '../correlation.js';

const Box = { In: 'in', Sent: 'sent' };
const when = iso => { try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };

export function Inbox() {
    const share = useShare();
    const [box, setBox] = useState(Box.In);
    const [messages, setMessages] = useState(null);
    const [open, setOpen] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
        if (!share) return;
        let gone = false;
        setMessages(null); setOpen(null);
        share.client.messages(box).then(m => !gone && setMessages(m), e => !gone && setError({ text: e.message, ref: correlationOf(e) }));
        return () => { gone = true; };
    }, [share, box]);
    if (!share?.settings?.logins) return <div className="inbox"><h1>Messages</h1><p className="empty">Messages need logins.</p></div>;
    const read = async m => {
        setOpen(open === m.id ? null : m.id);
        if (box !== Box.In || m.readAt) return;
        try {
            const done = await share.client.markRead(m.id);
            setMessages(ms => ms.map(x => (x.id === m.id ? { ...x, readAt: done.readAt } : x)));
            share.refreshUnread?.();
        } catch (e) { setError({ text: e.message, ref: correlationOf(e) }); }
    };
    return (
        <div className="inbox">
            <h1>Messages</h1>
            <div className="inbox-boxes" role="tablist">
                <button type="button" role="tab" aria-selected={box === Box.In} className={box === Box.In ? 'chosen' : 'quiet'} onClick={() => setBox(Box.In)}>Received</button>
                <button type="button" role="tab" aria-selected={box === Box.Sent} className={box === Box.Sent ? 'chosen' : 'quiet'} onClick={() => setBox(Box.Sent)}>Sent</button>
            </div>
            {error && <p className="error" role="alert">{error.text} <Ref id={error.ref} /></p>}
            {!messages ? <p className="busy">Loading…</p> : messages.length === 0 ? <p className="empty">No messages.</p> : (
                <ul className="inbox-list">
                    {messages.map(m => {
                        const unread = box === Box.In && !m.readAt;
                        return (
                            <li key={m.id} className={`${unread ? 'unread' : ''}${open === m.id ? ' open' : ''}`}>
                                <button type="button" className="quiet inbox-head" aria-expanded={open === m.id} onClick={() => read(m)}>
                                    <b>{box === Box.In ? m.from.name : `To ${m.to.map(r => r.name).join(', ')}`}</b>
                                    <span className="inbox-gist">{m.link && !m.text ? 'Shared a page with you' : m.text}</span>
                                    <small>{when(m.sentAt)}</small>
                                </button>
                                {open === m.id && (
                                    <div className="inbox-body">
                                        {m.text && <p>{m.text}</p>}
                                        {m.link && <p><a href={m.link}>{m.about?.entity ? `Open the ${m.about.entity}` : 'Open the page'} →</a></p>}
                                        {box === Box.Sent && <p className="why">{m.to.map(r => `${r.name}: ${r.readAt ? `read ${when(r.readAt)}` : 'not read yet'}`).join(' · ')}</p>}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

/** The menu entry's id: RuntimeApp shows the number unread beside it. */
export const INBOX = 'messages';

// In every application's menu that has messaging or sharing (RuntimeApp asks `when` with the Share settings).
if (!Extensions.shared.pages().some(p => p.id === INBOX))   // once, even when the module is loaded again (a reload in development)
    Extensions.shared.add({ pages: [{ id: INBOX, title: 'Messages', icon: '✉', builtIn: true, when: s => !!(s?.messaging || s?.sharing), Component: Inbox }] });
