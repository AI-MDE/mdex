// A person's notes kept in this browser (mde specs/design/framework/share-component.md, "When it's on"): with no
// logins (AUTH_MODE=none) the runtime keeps no notes, so the Share button offers Note only, private, kept here. The
// same calls as ShareClient's notes, so the Share panel uses either. Nothing leaves the browser: no screenshot is
// stored (too big for localStorage), no thread is shared or sent to the AI.

const KEY = 'mde.pages.notes';
const now = () => new Date().toISOString();

export class LocalNotes {
    /** The author of every note kept here: the person at this browser. */
    static ME = { id: 'me', name: 'Me' };

    /** The settings as the runtime gives them: notes only, private. */
    settings() { return Promise.resolve({ logins: false, annotations: true, sharedNotes: false, messaging: false, sharing: false, agent: false }); }

    onPage(page, { resolved = false } = {}) { return Promise.resolve(this.#all().filter(t => t.page === page && (resolved || t.status === 'open'))); }
    onRecord(entity, id, { resolved = false } = {}) { return Promise.resolve(this.#all().filter(t => t.entity === entity && t.recordId === id && (resolved || t.status === 'open'))); }

    create({ page, entity, id, element = null, text }) {
        if (!String(text ?? '').trim()) return Promise.reject(new Error("Write the note's text"));
        const at = now();
        const thread = {
            id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
            ...(page ? { page } : {}), ...(entity ? { entity, recordId: id } : {}), element, shared: false, status: 'open', author: LocalNotes.ME, screenshot: null,
            createdAt: at, updatedAt: at, comments: [{ n: 1, author: LocalNotes.ME, text: String(text).trim(), createdAt: at }],
        };
        this.#save([...this.#all(), thread]);
        return Promise.resolve(thread);
    }

    reply(threadId, text) { return this.#change(threadId, t => t.comments.push({ n: Math.max(0, ...t.comments.map(c => c.n)) + 1, author: LocalNotes.ME, text: String(text).trim(), createdAt: now() })); }
    update(threadId, { status }) { return this.#change(threadId, t => { if (status) t.status = status; }); }
    editComment(threadId, n, text) { return this.#change(threadId, t => { const c = t.comments.find(x => x.n === n); if (c) { c.text = String(text).trim(); c.updatedAt = now(); } }); }

    deleteComment(threadId, n) {
        const all = this.#all(), thread = all.find(t => t.id === threadId);
        if (!thread) return Promise.resolve(null);
        if (thread.comments[0]?.n === n) { this.#save(all.filter(t => t.id !== threadId)); return Promise.resolve(null); }
        return this.#change(threadId, t => { t.comments = t.comments.filter(c => c.n !== n); });
    }

    sendToAgent() { return Promise.reject(new Error('Notes kept in this browser are not sent to the AI')); }
    screenshotUrl() { return null; }

    #change(threadId, fn) {
        const all = this.#all(), thread = all.find(t => t.id === threadId);
        if (!thread) return Promise.reject(new Error('This note is gone'));
        fn(thread);
        thread.updatedAt = now();
        this.#save(all);
        return Promise.resolve(thread);
    }

    #all() { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }
    #save(threads) { try { localStorage.setItem(KEY, JSON.stringify(threads)); } catch { /* full or blocked: this visit only */ } }
}
