// The orchestrator in React: one per page. The address holds the context (?employee=e2); a choice adds to the
// browser's history, back and forward go to it without a read. Panels get view() and call choose() and run().
import { correlationOf } from '../correlation.js';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { createPage, contextNames } from '../orchestrator.js';

/** The address with the page's context set, the rest of it kept (an open tab: ?tab.<cell>=...). */
function merged(page, address) {
    const q = new URLSearchParams(location.search), mine = new URLSearchParams(address.replace(/^\?/, ''));
    for (const n of contextNames(page)) { q.delete(n); if (mine.get(n) != null) q.set(n, mine.get(n)); }
    return '?' + q.toString();
}

export function usePage(page, model, source, roles = [], authorize = null) {
    const who = roles.join(',');
    const orchestrator = useMemo(() => createPage(page, model, { ...source, roles, authorize }), [page, model, source, who, authorize]); // eslint-disable-line
    useEffect(() => {                                                  // unsaved changes: asked before leaving
        const ask = e => { if (orchestrator.dirty) { e.preventDefault(); e.returnValue = ''; } };
        addEventListener('beforeunload', ask);
        return () => removeEventListener('beforeunload', ask);
    }, [orchestrator]);
    // a change in a panel: kept in the page's draft and drawn, or refused with the reason
    const change = fn => { try { const r = fn(); setState(s => ({ ...s, message: '', failed: false })); redraw(); return r; } catch (e) { setState(s => ({ ...s, message: e.message, failed: true, messageId: correlationOf(e) })); } };
    const [, redraw] = useReducer(x => x + 1, 0);
    const [state, setState] = useState({ ready: false, busy: false, error: '', message: '' });

    useEffect(() => {
        let gone = false;
        orchestrator.open(location.search)
            .then(() => { if (gone) return; history.replaceState(null, '', merged(page, orchestrator.address())); setState(s => ({ ...s, ready: true })); })
            .catch(e => !gone && setState(s => ({ ...s, error: e.message, errorId: correlationOf(e) })));
        const back = () => { orchestrator.go(location.search); redraw(); };
        addEventListener('popstate', back);
        const stop = orchestrator.subscribe(() => { if (!gone) redraw(); });   // a page or a record read later has come
        return () => { gone = true; stop(); removeEventListener('popstate', back); };
    }, [orchestrator]);

    return {
        ...state,
        view: (name, term, sort) => orchestrator.view(name, term, sort),
        nothing: name => orchestrator.nothing(name),
        choose(name, key) {
            const address = merged(page, orchestrator.choose(name, key));
            if (address !== location.search) history.pushState(null, '', address);
            setState(s => ({ ...s, message: '' }));
            redraw();
        },
        // A context value set by a panel (a status, a range, a diagram's element): a step in the history, unless replace.
        set(name, value, { replace = false } = {}) {
            const r = change(() => orchestrator.set(name, value));
            if (r !== undefined) { const address = merged(page, r); if (address !== location.search) history[replace ? 'replaceState' : 'pushState'](null, '', address); }
        },
        /** A paged panel shown from another record (its pager). */
        pageTo(name, offset) { orchestrator.pageTo(name, offset); redraw(); },
        // A filter's value, or every filter of a Filter panel cleared: in the address, without a step in the history per key.
        filter(name, value) { history.replaceState(null, '', merged(page, orchestrator.filter(name, value))); redraw(); },
        clearFilters(panelName) { history.replaceState(null, '', merged(page, orchestrator.clearFilters(panelName))); redraw(); },
        edit: (name, key, field, v) => change(() => orchestrator.edit(name, key, field, v)),
        add(name, values) {
            const key = change(() => orchestrator.add(name, values));
            if (key && page.panels[name]?.chooses) history.pushState(null, '', merged(page, orchestrator.address()));
            return key;
        },
        remove: (name, key) => change(() => orchestrator.remove(name, key)),
        restore: (name, key) => change(() => orchestrator.restore(name, key)),
        get dirty() { return orchestrator.dirty; },
        pending: () => orchestrator.pending(),
        // For the Workbench, through the embedded application's bridge: the draft as kept, the context, how many reads.
        drafted: () => orchestrator.drafted(),
        context: () => orchestrator.context,
        reads: () => orchestrator.reads,
        discard() { orchestrator.discard(); history.replaceState(null, '', merged(page, orchestrator.address())); setState(s => ({ ...s, message: 'Changes discarded', failed: false })); redraw(); },
        async save() {
            const n = orchestrator.pending().length;
            setState(s => ({ ...s, busy: true, message: '' }));
            try { await orchestrator.save(); setState(s => ({ ...s, busy: false, message: `Saved: ${n} change${n === 1 ? '' : 's'}`, failed: false })); }
            catch (e) { setState(s => ({ ...s, busy: false, message: `Not saved: ${e.message}`, failed: true, messageId: correlationOf(e) })); }
            history.replaceState(null, '', merged(page, orchestrator.address()));
        },
        shape: () => orchestrator.shape(),
        sample: () => orchestrator.sample(),
        usePanels(panels) { orchestrator.usePanels(panels); redraw(); },
        /** The panels as they are being designed, given before they are drawn (no redraw of its own). */
        preview(panels) { orchestrator.usePanels(panels); },
        roles,
        /** An operation's form (its inputs), null when it asks for none; what is wrong with an input; who may. */
        form: (op, key) => orchestrator.form(op, key),
        checkInput: (op, values) => orchestrator.checkInput(op, values),
        may: (op, key) => orchestrator.may(op, key),
        say(message) { setState(s => ({ ...s, message, failed: false })); },
        /** An operation run; true when it was done (its message shown), false when refused (the reason shown). */
        async run(op, args, done) {
            setState(s => ({ ...s, busy: true, message: '' }));
            try { await orchestrator.run(op, args); setState(s => ({ ...s, busy: false, message: done ?? 'Saved' })); }
            catch (e) { setState(s => ({ ...s, busy: false, message: e.message, failed: true, messageId: correlationOf(e) })); return false; }
            setState(s => ({ ...s, failed: false }));
            return true;
        },
    };
}
