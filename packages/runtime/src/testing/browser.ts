// The steps in a browser (scenarios tagged @e2e), on the application's real pages. They rely on five
// conventions; an application whose screens differ adds its own steps (app/tests/steps.mjs):
//   1. sign in:   /login lists the people or roles to act as; a button named with the role's title
//   2. pages:     the design's `pages` say which page offers an action (`actions`) and its `route`
//   3. fields:    each field's label is its attribute's title in the design
//   4. actions:   the button is named with the operation's title (else its name: "Create", "Update")
//   5. refusals:  shown in an element with role="alert"
import type { World } from "./world.ts";

type Page = { route: string; kind: string; entity?: string; roles?: string[]; actions?: string[]; title?: string };
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The pages of the design, as [id, page]. */
const pages = (w: World) => [...w.model.pages] as [string, Page][];

/** The design page whose route the browser is on, if any. */
export function pageAt(w: World, pathname: string): string | undefined {
  const local = "/" + pathname.slice(w.ui!.basePath.length).replace(/^\/+/, "");
  return pages(w).find(([, p]) => new RegExp(`^${p.route.split("/").map((s) => (s.startsWith(":") ? "[^/]+" : escape(s))).join("/")}/?$`).test(local))?.[0];
}

async function signIn(w: World, role: string) {
  const id = w.role(role);
  if (w.ui!.signedInAs === id) return;
  const title = w.model.roles.get(id)?.title ?? id;
  const page = w.ui!.page;
  await page.goto(w.ui!.origin + w.ui!.basePath + "login");
  await page.getByRole("button", { name: new RegExp(escape(title), "i") }).first().click();
  await page.waitForLoadState("networkidle");
  w.ui!.signedInAs = id;
}

async function go(w: World, route: string, id?: string) {
  const path = route.replace(/:[A-Za-z]+/, id ?? "").replace(/^\/+/, "");
  await w.ui!.page.goto(w.ui!.origin + w.ui!.basePath + path);
  await w.ui!.page.waitForLoadState("networkidle");
}

function pageFor(w: World, role: string, action: string, kind?: string): [string, Page] {
  const id = w.role(role);
  const [entity] = action.split(".");
  const candidates = pages(w).filter(([, p]) => (p.roles ?? []).includes(id));
  const found = kind
    ? candidates.find(([, p]) => p.entity === entity && p.kind === kind)
    : candidates.find(([, p]) => (p.actions ?? []).includes(action));
  if (!found) throw new Error(`no page of the design ${kind ? `lists ${entity} as a ${kind}` : `offers ${action}`} to ${id}`);
  return found;
}

/** Performs an operation through its page: sign in, open the page, fill the fields by their titles, press the action. */
export async function perform(w: World, role: string, action: string, row: Record<string, unknown>, label?: string) {
  await signIn(w, role);
  const [entity, operation] = action.split(".");
  const [, page] = pageFor(w, role, action);
  await go(w, page.route, label ? await w.idOf(entity, label) : undefined);
  // Each cell as the person would enter it: typed, or chosen by its label (a record's label, an enum value).
  for (const [column, raw] of Object.entries(row)) {
    const text = String(raw ?? "");
    if (!text) continue;
    const field = w.ui!.page.getByLabel(new RegExp(`^${escape(w.attributeTitle(entity, column))}`, "i")).first();
    if ((await field.evaluate((el: Element) => el.tagName)) === "SELECT") await field.selectOption({ label: text });
    else await field.fill(text);
  }
  const design = (w.model.entities.get(entity) as any).design?.operations?.[operation];
  const button = design?.title ?? capital(operation);
  await w.ui!.page.getByRole("button", { name: new RegExp(`^${escape(button)}`, "i") }).first().click();
  await w.ui!.page.waitForLoadState("networkidle");
}

/** Opens an entity's list, or one record's page. */
export async function openFor(w: World, role: string, action: string, kind: string, label?: string) {
  await signIn(w, role);
  const [entity] = action.split(".");
  const [, page] = pageFor(w, role, action, kind);
  await go(w, page.route, label ? await w.idOf(entity, label) : undefined);
}

export async function seeRows(w: World, n: number) {
  const count = await w.ui!.page.locator("tbody tr").count();
  if (count !== n) throw new Error(`the page shows ${count} rows, not ${n}`);
}
export async function seeText(w: World, text: string) {
  if (!w.ui) throw new Error(`"they see "${text}"" is a browser step: tag the scenario @e2e`);
  await w.ui.page.getByText(text).first().waitFor({ state: "visible", timeout: 5000 });
}
export async function noAlert(w: World) {
  await w.ui!.page.waitForTimeout(200);
  if (await w.ui!.page.getByRole("alert").first().isVisible().catch(() => false)) throw new Error(`the page shows a refusal: ${await w.ui!.page.getByRole("alert").first().innerText()}`);
}
export async function seeAlert(w: World, message?: string) {
  const alert = w.ui!.page.getByRole("alert").first();
  await alert.waitFor({ state: "visible", timeout: 5000 }).catch(() => { throw new Error("the refusal is not shown on the page (an element with role=\"alert\")"); });
  if (message && !(await alert.innerText()).includes(message)) throw new Error(`the page's refusal does not say "${message}"`);
}
