// `<HelpPanel path={location.pathname} />`: the help beside the page (docs/online-help.md §4). The
// guide's section first, as written; below it, what the design says of the page for this user:
// what they can do here, the fields, what may refuse them, where to go next. Collapsible; open by
// default on a wide screen, closed on a narrow one, and remembered in this browser.
//
// It has class names (`mde-help`, `mde-help__…`) and no styling of its own, so a Carbon application
// and a plain one each style it their way. Written without JSX: the package's code runs with its
// types stripped.
import { createElement as h, useState, type ReactNode } from "react";
import { useHelp, type UseHelpOptions } from "./useHelp.ts";
import type { HelpLink, PageHelp } from "../types.ts";

export type HelpPanelProps = UseHelpOptions & {
  /** The current route (the router's location). */
  path: string;
  /** The panel's heading; "Help" by default. */
  title?: string;
  /** Open at first; by default, open on a screen at least 1100px wide, unless this browser closed it. */
  defaultOpen?: boolean;
  /** A link to another page, as the application's router makes one (its base path, no reload); a plain `<a>` by default. */
  renderLink?: (link: HelpLink & { route: string }) => ReactNode;
};

const STORE = "mde-help-open";
const remembered = (): boolean | null => {
  try { const v = globalThis.localStorage?.getItem(STORE); return v == null ? null : v === "1"; } catch { return null; }
};
const remember = (open: boolean) => { try { globalThis.localStorage?.setItem(STORE, open ? "1" : "0"); } catch { /* private window: not remembered */ } };
const wide = () => (globalThis.matchMedia ? globalThis.matchMedia("(min-width: 1100px)").matches : true);

export function HelpPanel({ path, title = "Help", defaultOpen, renderLink, ...options }: HelpPanelProps): ReactNode {
  const [open, setOpen] = useState<boolean>(() => remembered() ?? defaultOpen ?? wide());
  const { help, loading } = useHelp(path, options);
  const toggle = () => { setOpen(!open); remember(!open); };
  const button = h("button", { type: "button", className: "mde-help__toggle", "aria-expanded": open, onClick: toggle }, open ? `Hide ${title.toLowerCase()}` : title);
  if (!open) return h("aside", { className: "mde-help mde-help--closed", "aria-label": title }, button);
  return h("aside", { className: "mde-help", "aria-label": title },
    h("header", { className: "mde-help__header" }, h("h2", null, help?.title ?? title), button),
    loading && !help ? h("p", { className: "mde-help__loading" }, "Loading…") : null,
    !loading && !help ? h("p", { className: "mde-help__none" }, "There is no help for this page yet.") : null,
    help ? HelpBody(help, options.baseUrl ?? "", renderLink) : null,
  );
}

function HelpBody(help: PageHelp, baseUrl: string, renderLink?: HelpPanelProps["renderLink"]): ReactNode {
  // The guide's images are the help server's (`/help/files/…`), which need not be the page's.
  const html = help.guide ? help.guide.html.replace(/(src|href)="\/help\/files\//g, `$1="${baseUrl}/help/files/`) : "";
  const section = (key: string, heading: string, items: ReactNode[]) =>
    items.length ? h("section", { key, className: `mde-help__${key}` }, h("h3", null, heading), h("ul", null, ...items)) : null;
  return h("div", { className: "mde-help__body" },
    help.guide ? h("div", { className: "mde-help__guide", dangerouslySetInnerHTML: { __html: html } }) : null,
    section("actions", "What you can do here", help.actions.map((a) => h("li", { key: a.action }, h("strong", null, a.title), a.description ? ` — ${a.description}` : ""))),
    section("fields", "The fields", help.fields.map((f) => h("li", { key: f.name },
      h("strong", null, f.title), f.required ? " (required)" : "",
      f.description ? ` — ${f.description}` : "",
      f.values?.length ? h("span", { className: "mde-help__values" }, ` One of: ${f.values.join(", ")}.`) : null))),
    section("rules", "What may stop you", help.rules.map((r) => h("li", { key: r.id },
      h("strong", null, r.title), r.statement ? ` — ${r.statement}` : "",
      r.message ? h("span", { className: "mde-help__message" }, ` You would see: “${r.message}”`) : null))),
    // A page whose route takes a record (`/cases/:id`) is named, not linked: which record is the user's to choose.
    section("links", "Where to go next", help.links.map((l) => h("li", { key: l.page },
      l.route && !l.route.includes(":") ? (renderLink ? renderLink({ ...l, route: l.route }) : h("a", { href: l.route }, l.title)) : l.title))),
  );
}
