// The pages of an application on the server: each page's JSON as written (pagesDir), and the layout an administrator
// saved for everyone (savedDir: the page with that layout), which wins while it is there. A layout is checked as any
// page is (check.js) before it is written; one that is not right is refused with what is wrong. Back to the original:
// the saved one removed. (OWF's PUT and DELETE /ui/page/<name>.json, B26.)
import fs from 'node:fs';
import path from 'node:path';
import { checkPage } from '../check.js';

export function createPagesStore({ pagesDir, savedDir, model }) {
    const file = (dir, id) => path.join(dir, `${id}.page.json`);
    const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    const known = id => /^[\w-]+$/.test(id) && fs.existsSync(file(pagesDir, id));
    return {
        /** Every page: its id, title, and whether a saved layout is in use. */
        list() {
            return fs.readdirSync(pagesDir).filter(f => f.endsWith('.page.json')).map(f => f.replace(/\.page\.json$/, ''))
                .map(id => ({ id, title: read(file(pagesDir, id)).title ?? id, saved: fs.existsSync(file(savedDir, id)) }));
        },
        /** A page as it is used: { page, saved }, or null. */
        get(id) {
            if (!known(id)) return null;
            const saved = fs.existsSync(file(savedDir, id));
            return { page: read(file(saved ? savedDir : pagesDir, id)), saved };
        },
        /** A layout, and the panels if given, saved for everyone: { ok: true } or { ok: false, problems }. */
        save(id, layout, panels) {
            if (!known(id)) return { ok: false, problems: [`no page ${id}`] };
            const page = { ...read(file(pagesDir, id)), layout, ...(panels ? { panels } : {}) };
            const problems = checkPage(page, model);
            if (problems.length) return { ok: false, problems };
            fs.mkdirSync(savedDir, { recursive: true });
            const f = file(savedDir, id);
            fs.writeFileSync(f + '.tmp', JSON.stringify(page, null, 2) + '\n');
            fs.renameSync(f + '.tmp', f);
            return { ok: true };
        },
        /** Back to the page as written. */
        reset(id) {
            if (!known(id)) return false;
            fs.rmSync(file(savedDir, id), { force: true });
            return true;
        },
    };
}

/** The store's routes, for a Node server or Vite's dev server: GET /pages-api, GET|PUT|DELETE /pages-api/<id>. */
export function pagesRoutes(store) {
    return async (req, res, next) => {
        const m = /^\/pages-api(?:\/([\w-]+))?\/?(?:\?.*)?$/.exec(req.url ?? '');
        if (!m) return next?.();
        const send = (status, body) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
        const id = m[1];
        if (!id) return req.method === 'GET' ? send(200, store.list()) : send(405, { error: 'GET only' });
        if (req.method === 'GET') { const got = store.get(id); return got ? send(200, got) : send(404, { error: `no page ${id}` }); }
        if (req.method === 'DELETE') return store.reset(id) ? send(200, store.get(id)) : send(404, { error: `no page ${id}` });
        if (req.method === 'PUT') {
            let body = '';
            for await (const chunk of req) body += chunk;
            let layout, panels;
            try { ({ layout, panels } = JSON.parse(body)); } catch { return send(400, { problems: ['not JSON'] }); }
            const r = store.save(id, layout, panels);
            return r.ok ? send(200, store.get(id)) : send(400, { problems: r.problems });
        }
        send(405, { error: 'GET, PUT or DELETE' });
    };
}
