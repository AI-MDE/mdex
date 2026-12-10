// The HR demo's Employee Directory drawn by the framework: its page JSON (from the page store: as written, or as an
// administrator saved it), its model, and a source. ?source=api reads the HR demo's own API (its server on :3001,
// proxied); otherwise the sample's page data, in memory. This sample has no sign-in: anyone may design.
import { createRoot } from 'react-dom/client';
import { Page } from '../src/react/Page.jsx';
import { Extensions } from '../src/extensions.js';
import { sampleSource, hrdemoSource } from '../src/sources.js';
import model from '../samples/hrdemo/model.json';
import data from '../samples/hrdemo/data/employee-directory.json';
import './page.css';

const ID = 'employee-directory';
const api = new URLSearchParams(location.search).get('source') === 'api';
// ?paged=<n>: the employee list read <n> at a time, by the sample's source (pages-extensions.md, core 2b)
const pageSize = Number(new URLSearchParams(location.search).get('paged')) || 0;
const source = api ? hrdemoSource('/api', { 'x-principal-id': 'dev-hr-admin', 'x-principal-roles': 'hr-administrator,hr-manager' })
    : sampleSource(data, { delay: 150, ...(pageSize ? { paged: { lists: ['employees'] } } : {}) });
const paged = page => (pageSize ? { ...page, panels: { ...page.panels, 'employee-list': { ...page.panels['employee-list'], read: { pageSize } } } } : page);
// ?hooks=1: the List hooks and a control of the sample's own (pages-extensions.md, core 1): Transfer on each row, the
// email drawn by its user name
const hooks = new URLSearchParams(location.search).get('hooks') === '1';
if (hooks) Extensions.shared.add({ controls: [{ name: 'user-name', title: 'User name', accepts: { roles: ['contact'] }, replaces: true,
    View: ({ value }) => <span className="user-name" title={value}>{String(value ?? '').split('@')[0]}</span> }] });
const hooked = page => (hooks ? { ...page, panels: { ...page.panels, 'employee-list': { ...page.panels['employee-list'], rowActions: ['employee.transfer'],
    select: page.panels['employee-list'].select.map(s => (s.field === 'email' ? { ...s, control: 'user-name' } : s)) } } } : page);
// ?help=1: descriptions in the model, for the Help add-on's one "?" on a panel's title bar (pages-extensions.md, add-ons)
if (new URLSearchParams(location.search).get('help') === '1') {
    const e = model.entities.employee;
    e.description = 'A person employed by the company.';
    for (const [name, text] of [['Full Name', 'As on their contract.'], ['Department', 'Where they work now.']])
        e.properties.find(x => x.name === name).description = text;
}
const call = async (method, body) => (await fetch(`/pages-api/${ID}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })).json();
const store = { save: (layout, panels) => call('PUT', { layout, panels }), reset: () => call('DELETE') };

call('GET').then(({ page, saved }) =>
    createRoot(document.getElementById('root')).render(<Page page={hooked(paged(page))} saved={saved} model={model} source={source} store={store} canDesign tryRoles />));
