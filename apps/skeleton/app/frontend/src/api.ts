// The one data-access module: every page reads and writes through it. The runtime is this page's own origin.
export type Model = { entities: Record<string, { name: string; title?: string; plural?: string }> };

async function answer<T>(r: Response): Promise<T> {
  const data = r.status === 204 ? {} : await r.json();
  if (!r.ok) throw new Error((data as { message?: string }).message || "The request failed.");
  return data as T;
}

export const model = () => fetch("/model", { credentials: "include" }).then((r) => answer<Model>(r));
export const list = <T,>(entity: string) => fetch(`/api/${entity}`, { credentials: "include" }).then((r) => answer<T[]>(r));
export const get = <T,>(entity: string, id: string) => fetch(`/api/${entity}/${encodeURIComponent(id)}`, { credentials: "include" }).then((r) => answer<T>(r));
export const run = <T,>(entity: string, operation: string, body: unknown) =>
  fetch(`/api/${entity}/${operation}`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => answer<T>(r));
