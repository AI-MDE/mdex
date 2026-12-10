// The Share component's data calls (mde specs/design/framework/share-component.md): its notes, messages and shares on
// the runtime's API (/api/share, /api/annotations, /api/people, /api/messages), as the signed-in person. Each call is
// one action, with its correlation ID (src/correlation.js); a refusal keeps the runtime's reason and ID. No React.
import { newCorrelationId } from './correlation.js';

export class ShareClient {
    /** `origin`: the runtime's (none: this page's); `headers`: who is calling when there are no logins. */
    constructor({ origin = '', headers = {} } = {}) {
        this.origin = origin;
        this.headers = headers;
    }

    /** What the Share button offers here: { logins, annotations, sharedNotes, messaging, sharing, agent }. */
    settings() { return this.#call('GET', '/api/share'); }

    // ---- notes ----

    /** The threads on a page (its id); the resolved ones too when asked. */
    onPage(page, { resolved = false } = {}) { return this.#call('GET', `/api/annotations?${new URLSearchParams({ page, ...(resolved ? { resolved: '1' } : {}) })}`); }
    /** The threads on a record. */
    onRecord(entity, id, { resolved = false } = {}) { return this.#call('GET', `/api/annotations?${new URLSearchParams({ entity, id, ...(resolved ? { resolved: '1' } : {}) })}`); }
    /** A new thread: { page?, entity?, id?, element?, text, shared, screenshot? }. */
    create(note) { return this.#call('POST', '/api/annotations', note); }
    reply(threadId, text) { return this.#call('POST', `/api/annotations/${encodeURIComponent(threadId)}/comments`, { text }); }
    /** { shared?, status? } */
    update(threadId, change) { return this.#call('PATCH', `/api/annotations/${encodeURIComponent(threadId)}`, change); }
    editComment(threadId, n, text) { return this.#call('PATCH', `/api/annotations/${encodeURIComponent(threadId)}/comments/${n}`, { text }); }
    /** The comment deleted; the thread as it now is, or null when it went with its first comment. */
    deleteComment(threadId, n) { return this.#call('DELETE', `/api/annotations/${encodeURIComponent(threadId)}/comments/${n}`); }
    sendToAgent(threadId) { return this.#call('POST', `/api/annotations/${encodeURIComponent(threadId)}/agent`); }
    /** The address of a thread's screenshot (an <img src>, sent with the session cookie). */
    screenshotUrl(threadId) { return `${this.origin}/api/annotations/${encodeURIComponent(threadId)}/screenshot`; }

    // ---- messages and shares ----

    /** Team members whose name holds `q`: [{ id, name, roles }]. */
    people(q = '') { return this.#call('GET', `/api/people?${new URLSearchParams({ q })}`); }
    /** The person's messages, newest first: `in` (sent to them) or `sent`. */
    messages(box = 'in') { return this.#call('GET', `/api/messages?${new URLSearchParams({ box })}`); }
    /** { to: [userId], text, about?: { entity, id } | { page }, link? }: a share is a message with its link. */
    send(message) { return this.#call('POST', '/api/messages', message); }
    markRead(messageId) { return this.#call('PATCH', `/api/messages/${encodeURIComponent(messageId)}`, { read: true }); }

    async #call(method, path, body) {
        const correlationId = newCorrelationId();
        const r = await fetch(`${this.origin}${path}`, {
            method, credentials: 'include',
            headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...this.headers, 'X-Correlation-Id': correlationId },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        if (r.status === 204) return null;
        const answer = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(answer.message ?? `${path}: ${r.status}`), { status: r.status, correlationId: answer.correlationId ?? r.headers.get('X-Correlation-Id') ?? correlationId });
        return answer;
    }
}
