// The HR demo's Employee Directory drawn by the framework: its page JSON (from the page store: as written, or as an
// administrator saved it), its model, and a source. ?source=api reads the HR demo's own API (its server on :3001,
// proxied); otherwise the sample's page data, in memory. This sample has no sign-in: anyone may design.
import { createRoot } from 'react-dom/client';
import { Page } from '../src/react/Page.jsx';
import { sampleSource, hrdemoSource } from '../src/sources.js';
import model from '../samples/hrdemo/model.json';
import data from '../samples/hrdemo/data/employee-directory.json';
import './page.css';

const ID = 'employee-directory';
const api = new URLSearchParams(location.search).get('source') === 'api';
const source = api ? hrdemoSource('/api', { 'x-principal-id': 'dev-hr-admin', 'x-principal-roles': 'hr-administrator,hr-manager' }) : sampleSource(data, { delay: 150 });
const call = async (method, body) => (await fetch(`/pages-api/${ID}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })).json();
const store = { save: (layout, panels) => call('PUT', { layout, panels }), reset: () => call('DELETE') };

call('GET').then(({ page, saved }) =>
    createRoot(document.getElementById('root')).render(<Page page={page} saved={saved} model={model} source={source} store={store} canDesign tryRoles />));
