// The model of an MDE application, read from its specs (specs/business/entities/*.md): each entity's properties with their
// kind and role, its statuses, its operations and who may run them. A stand-in for the runtime's GET /model, which the
// MDE runtime serves (mdex packages/runtime); the same shape, so a page is checked against either.
import fs from 'node:fs';
import path from 'node:path';

export function modelFromSpecs(app) {
    const dir = path.join(app, 'specs/business/entities');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.md') && f !== 'README.md');
    const ids = files.map(f => f.replace(/\.md$/, ''));
    const entities = {};
    for (const f of files) {
        const md = fs.readFileSync(path.join(dir, f), 'utf8').split('\r\n').join('\n');
        const id = md.match(/^id:\s*(\S+)/m)?.[1] ?? f.replace(/\.md$/, '');
        entities[id] = {
            name: md.match(/^# (.+)$/m)?.[1].trim() ?? id,
            properties: table(section(md, 'Properties')).map(r => {
                const p = { name: r.property, kind: r.kind, role: r.role };
                if (r.kind === 'relationship') p.entity = target(r, ids);
                return p;
            }),
            statuses: statuses(section(md, 'Lifecycle / Status Values')),
            operations: table(section(md, 'Operations')).map(r => ({
                id: (r.operation ?? r['operation id']).replace(/`/g, ''), kind: r.kind,
                roles: (r['permitted roles'] ?? r['roles permitted'] ?? '').split(',').map(s => s.trim()).filter(Boolean),
            })),
        };
    }
    return { source: path.basename(path.resolve(app)), entities };
}

const section = (md, h) => (md.split(/^## /m).find(s => s.startsWith(h + '\n')) ?? '').split('\n').slice(1).join('\n');
function table(text) {
    const rows = text.split('\n').filter(l => l.trim().startsWith('|'));
    if (rows.length < 2) return [];
    const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const head = cells(rows[0]).map(h => h.toLowerCase());
    return rows.slice(2).map(l => Object.fromEntries(cells(l).map((c, i) => [head[i], c])));
}
function statuses(text) {
    const rows = table(text);
    if (rows.length) return rows.map(r => r.status);
    return text.split('\n').filter(l => /^- /.test(l)).map(l => l.slice(2).trim()).filter(s => !/^no independent/i.test(s));
}
// A relationship's entity: one named in its meaning ({{entity:x}}), else its name (Skills → skill, Department → department).
function target(r, ids) {
    const named = Object.values(r).join(' ').match(/\{\{entity:([\w-]+)\}\}/)?.[1];
    if (named) return named;
    const k = r.property.toLowerCase().replace(/\s+/g, '-');
    return [k, k.replace(/s$/, ''), k.replace(/ies$/, 'y')].find(x => ids.includes(x)) ?? null;
}
