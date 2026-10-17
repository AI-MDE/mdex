// HR-Prototype's one data-access module (method/features/prototyping/data-source-switch.md): every
// page reads and writes through it, and it alone knows which source answers. That is the
// application's own backend (API_BASE) or the MDE runtime, as `config.json` says. The server builds
// that file from the project-root .env, so switching source is a change to .env and a restart; the
// pages never change.
//
// From either source the pages get the same operations, records, grants, and errors. For the runtime
// it maps:
//   paths       /api/<Entity>[/<id>], for the project named by `folder`
//   the role    sent as the x-role header; the grants are read from the runtime's Authorization
//   field names the runtime's are the design's (assigns, belongsTo); the pages' are each field's
//               column in camelCase (employee_id: employeeId), as the backend's are
type Row = Record<string, any>;
export type Grants = Record<string, Record<string, string[]>>;
export type Session = { role: string; grants: Grants };
type Config = { source: 'api'; api: string } | { source: 'runtime'; runtime: string; project: string };

let settings: Promise<Config> | undefined;
const config = () => settings ??= fetch(import.meta.env.BASE_URL + 'config.json').then((r) => r.json());

async function answer(r: Response) {
  const data = r.status === 204 ? {} : await r.json();
  if (!r.ok) throw new Error(data.message || data.error || 'The request failed.');
  return data;
}

// ---- the application's own backend ----
function backend(c: { api: string }, url: string, method = 'GET', body?: unknown) {
  return fetch(c.api + url, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }).then(answer);
}

// ---- the MDE runtime ----
const ROLE = 'hrproto-role';
const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
let runtimeModel: Promise<Record<string, any>> | undefined;
function runtime(c: { runtime: string; project: string }, path: string, method = 'GET', body?: unknown) {
  const url = new URL(c.runtime.replace(/\/$/, '') + path);
  url.searchParams.set('folder', c.project);
  const role = sessionStorage.getItem(ROLE) || '';
  return fetch(url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(role ? { 'x-role': role } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(answer);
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
    return [entity, { read: granted('get'), create: granted('create'), update: granted('update') }];
  }));
}

// ---- what the pages use ----

/** The chosen demo role and what it may do; refused when no role is chosen yet. */
export async function session(): Promise<Session> {
  const c = await config();
  if (c.source === 'api') return backend(c, '/session');
  const role = sessionStorage.getItem(ROLE);
  if (!role) throw new Error('Choose a demo role to continue.');
  return { role, grants: await runtimeGrants(c) };
}

/** Chooses the demo role. */
export async function chooseRole(role: string): Promise<Session> {
  const c = await config();
  if (c.source === 'api') return backend(c, '/session', 'POST', { role });
  sessionStorage.setItem(ROLE, role);
  return { role, grants: await runtimeGrants(c) };
}

/** An entity's records the role may read. */
export async function list(entity: string): Promise<Row[]> {
  const c = await config();
  if (c.source === 'api') return backend(c, '/records/' + entity);
  const { toPage } = await names(c, entity);
  return (await runtime(c, '/api/' + entity)).map((r: Row) => rename(r, toPage));
}

/** Creates a record; returns it as stored. */
export async function create(entity: string, data: Row): Promise<Row> {
  const c = await config();
  if (c.source === 'api') return backend(c, '/records/' + entity, 'POST', data);
  const { toPage, toRuntime } = await names(c, entity);
  return rename(await runtime(c, '/api/' + entity, 'POST', rename(data, toRuntime)), toPage);
}

/** Updates a record; returns it as stored. */
export async function update(entity: string, id: string, data: Row): Promise<Row> {
  const c = await config();
  if (c.source === 'api') return backend(c, '/records/' + entity + '/' + id, 'PUT', data);
  const { toPage, toRuntime } = await names(c, entity);
  return rename(await runtime(c, '/api/' + entity + '/' + encodeURIComponent(id), 'PATCH', rename(data, toRuntime)), toPage);
}
