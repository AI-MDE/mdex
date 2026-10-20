// A page's help, for whoever asks (docs/online-help.md §2): its section of the user guide, then what
// the design says of it (the actions the caller may take, the fields, the rules that may refuse
// them, where to go next). A page the caller may not open has no help for them; a page with no
// section in the guide has the design's part alone.
//
//   const help = HelpService.forProject("/path/to/app");             // reads specs/ and app/docs/
//   const help = new HelpService({ catalog, guide, grants });         // a server's own model and grants
//   help.routeHelp("/cases/123", { roles: ["hrAdministrator"] });
import path from "node:path";
import type { Caller, DesignParts, Grants, PageHelp } from "./types.ts";
import { PageCatalog } from "./PageCatalog.ts";
import { UserGuide } from "./UserGuide.ts";
import { MarkdownRenderer } from "./MarkdownRenderer.ts";
import { DesignFiles } from "./DesignFiles.ts";
import { AuthorizationGrants, PageAccess } from "./AuthorizationGrants.ts";

export type HelpServiceOptions = { catalog: PageCatalog; guide: UserGuide; grants?: Grants };

/** Where the help's route for the guide's files is (`<img src>` in a section is made to point there). */
export const HELP_FILES = "/help/files/";

export class HelpService {
  readonly catalog: PageCatalog;
  readonly guide: UserGuide;
  readonly #grants: Grants;

  constructor({ catalog, guide, grants = () => true }: HelpServiceOptions) {
    this.catalog = catalog;
    this.guide = guide;
    this.#grants = grants;
  }

  /**
   * The help of a project as it is on disk: the design from `specs/design/`, the guide at
   * `app/docs/user-guide.md`, the grants from `specs/design/authorization.json`. `parts` and
   * `grants` replace the files when the server has them already (the MDE runtime's model).
   */
  static forProject(project: string, { specs = "specs", app = "app", parts, grants }: { specs?: string; app?: string; parts?: DesignParts; grants?: Grants } = {}): HelpService {
    const specsDir = path.resolve(project, specs);
    const docs = HelpService.docsDir(project, app);
    return new HelpService({
      catalog: new PageCatalog(parts ?? DesignFiles.read(specsDir)),
      guide: new UserGuide(path.join(docs, "user-guide.md"), new MarkdownRenderer((url) => (/^[a-z]+:|^\//i.test(url) ? url : HELP_FILES + url.replace(/^\.\//, "")))),
      grants: grants ?? AuthorizationGrants.fromFile(path.join(specsDir, "design", "authorization.json")).allows,
    });
  }

  /** The guide's folder: its images are served from there. */
  static docsDir(project: string, app = "app"): string { return path.join(path.resolve(project, app), "docs"); }

  /** The help of the page a route is, or null: no designed page there, or not one the caller may open. */
  routeHelp(route: string, caller: Caller): PageHelp | null {
    const page = this.catalog.pageFor(route);
    return page ? this.pageHelp(page, caller) : null;
  }

  /** The page's help, for the caller; null when there is no such page or the caller may not open it. */
  pageHelp(pageId: string, caller: Caller): PageHelp | null {
    const page = this.catalog.page(pageId);
    if (!page || !PageAccess.mayOpen(caller, page.roles)) return null;
    const actions = this.catalog.actions(pageId).filter((a) => {
      const [entity, operation] = a.action.split(".");
      return this.#grants(caller, entity, operation);
    });
    return {
      page: pageId, title: String(page.title ?? pageId).trim(), ...(page.route ? { route: page.route } : {}),
      guide: this.guide.section(pageId),
      actions, fields: this.catalog.fields(pageId), rules: this.catalog.rules(actions.map((a) => a.action)),
      links: this.catalog.links(pageId).filter((l) => PageAccess.mayOpen(caller, this.catalog.page(l.page)?.roles)),
    };
  }
}
