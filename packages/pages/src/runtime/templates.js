// The built-in page templates (pages-extensions.md, core 1, pages): a dashboard for each designed dashboard and a
// profile page for each root entity, registered as any application's template is (Extensions … templates), so the
// runtime app asks the registry rather than naming them. An application may register its own, or replace these.
import { Extensions } from '../extensions.js';
import { ProfilePages } from './ProfilePages.js';
import { DashboardPages } from './DashboardPages.js';

export const BUILT_IN_TEMPLATES = [
    { name: 'dashboards', builtIn: true, pages: (model, ui = {}) => new DashboardPages(model, ui.pages ?? {}).pages() },
    { name: 'profiles', builtIn: true, pages: (model, ui = {}) => new ProfilePages(model, ui.profiles).pages() },
];
// registered once; one an application registered first under the same name (its replacement) is kept
const have = new Set(Extensions.shared.templates().map(t => t.name));
Extensions.shared.add({ templates: BUILT_IN_TEMPLATES.filter(t => !have.has(t.name)) });

/** Every template's pages, the built-ins first, then the application's (a later page with the same id wins). */
export function templatePages(model, ui = {}) {
    const all = Extensions.shared.templates();
    return Object.assign({}, ...[...all.filter(t => t.builtIn), ...all.filter(t => !t.builtIn)].map(t => t.pages(model, ui)));
}
