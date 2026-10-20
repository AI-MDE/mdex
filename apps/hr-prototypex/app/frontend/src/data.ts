import {roles} from '../../shared/model';
import type {PageHelp} from '@ai-mde/help';
// HR-Prototype's one data-access module (method/features/prototyping/data-source-switch.md): every
// page reads and writes through it, and it alone knows the MDE runtime, which holds the records. Where
// the runtime is comes from `config.json`, which the pages' server builds from the project-root .env.
//
// It maps:
//   paths       /api/<Entity>[/<id>], for the project named by `folder`
//   the role    sent as the x-role header; the grants are read from the runtime's Authorization
//   field names the runtime's are the design's (assigns, belongsTo); the pages' are each field's
//               column in camelCase (employee_id: employeeId), as the backend's are
type Row = Record<string, any>;
export type Grants = Record<string, Record<string, string[]>>;
export type Session = { role: string; grants: Grants };
type Config = { source: 'runtime'; runtime: string; project: string };

let settings: Promise<Config> | undefined;
const config = () => settings ??= fetch(import.meta.env.BASE_URL + 'config.json').then((r) => r.json());

async function answer(r: Response) {
  const data = r.status === 204 ? {} : await r.json();
  if (!r.ok) throw new Error(data.message || data.error || 'The request failed.');
  return data;
}

// ---- the MDE runtime ----
const ROLE = 'hrproto-role';
const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
let runtimeModel: Promise<Record<string, any>> | undefined;
function runtime(c: { runtime: string; project: string }, path: string, method = 'GET', body?: unknown) {
  const url = new URL(c.runtime.replace(/\/$/, '') + path);
  url.searchParams.set('folder', c.project);
  const role = sessionStorage.getItem(ROLE) || '';
  return fetch(url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(role ? { 'x-role': role, 'x-actor': (roles[role] || role) + ' (demo)' } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(answer);
}
const model = (c: { runtime: string; project: string }) => runtimeModel ??= runtime(c, '/model');
async function names(c: { runtime: string; project: string }, entity: string) {
  const attributes: Record<string, { column?: string }> = (await model(c))[entity]?.attributes || {};
  const toPage = Object.fromEntries(Object.entries(attributes).map(([a, s]) => [a, s.column ? camel(s.column) : a]));
  return { toPage, toRuntime: Object.fromEntries(Object.entries(toPage).map(([a, p]) => [p, a])) };
}
const rename = (row: Row, names: Record<string, string>) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [names[k] ?? k, v]));
async function runtimeGrants(c: { runtime: string; project: string }): Promise<Grants> {
  const entities = await model(c);
  return Object.fromEntries(Object.entries(entities).map(([entity, d]: [string, any]) => {
    const granted = (op: string) => Object.entries(d.authorization?.[op] || {}).filter(([, v]) => v === 'Yes').map(([role]) => role);
    // Every operation by its name (a transition, a custom one: complete, link, assign), `get` as read.
    const operations = Object.keys(d.authorization || {}).filter((op) => op !== 'get' && op !== 'list');
    return [entity, { read: granted('get'), ...Object.fromEntries(operations.map((op) => [op, granted(op)])) }];
  }));
}

// ---- what the pages use ----

/** The chosen demo role and what it may do; refused when no role is chosen yet. */
export async function session(): Promise<Session> {
  const c = await config();
  const role = sessionStorage.getItem(ROLE);
  if (!role) throw new Error('Choose a demo role to continue.');
  return { role, grants: await runtimeGrants(c) };
}

/** Chooses the demo role. */
export async function chooseRole(role: string): Promise<Session> {
  const c = await config();
  sessionStorage.setItem(ROLE, role);
  return { role, grants: await runtimeGrants(c) };
}

/**
 * The online help of the page at `path` (@ai-mde/help, served by the runtime): the user guide's
 * section for it and what the design says of it for this role; null when there is none. The guide's
 * images are the runtime's (`/help/files/…`), so they are given its address.
 */
export async function helpFor(path: string): Promise<PageHelp | null> {
  const c = await config();
  try {
    const help: PageHelp = await runtime(c, '/help/route?path=' + encodeURIComponent(path));
    const files = c.runtime.replace(/\/$/, '') + '/help/files/';
    return help.guide ? { ...help, guide: { ...help.guide, html: help.guide.html.replace(/(src|href)="\/help\/files\//g, `$1="${files}`) } } : help;
  } catch { return null; }
}

/** An entity's records the role may read. */
export async function list(entity: string): Promise<Row[]> {
  const c = await config();
  const { toPage } = await names(c, entity);
  return (await runtime(c, '/api/' + entity)).map((r: Row) => rename(r, toPage));
}

/** Creates a record; returns it as stored. */
export async function create(entity: string, data: Row): Promise<Row> {
  const c = await config();
  const { toPage, toRuntime } = await names(c, entity);
  return rename(await runtime(c, '/api/' + entity, 'POST', rename(data, toRuntime)), toPage);
}

/** Updates a record; returns it as stored. */
export async function update(entity: string, id: string, data: Row): Promise<Row> {
  const c = await config();
  const { toPage, toRuntime } = await names(c, entity);
  return rename(await runtime(c, '/api/' + entity + '/' + encodeURIComponent(id), 'PATCH', rename(data, toRuntime)), toPage);
}

/**
 * Runs an operation of an entity (a transition, a custom one): POST /api/<Entity>/<operation>, its
 * record named by `id`. The body is in the runtime's names (a target is `{ kind, entity, id }`).
 */
export async function run(entity: string, operation: string, body: Row): Promise<Row> {
  const c = await config();
  const { toPage } = await names(c, entity);
  return rename(await runtime(c, '/api/' + entity + '/' + operation, 'POST', body), toPage);
}

/** Local assignment approval service; all request writes go through its guarded commands. */
export async function assignmentRequest(path='',body?:Row,person=''):Promise<any>{
 return fetch(import.meta.env.BASE_URL+'assignment-requests'+path,{method:body?'POST':'GET',headers:{'x-role':sessionStorage.getItem(ROLE)||'','x-person':person,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}).then(answer);
}

