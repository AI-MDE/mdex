// Online help (docs/online-help.md): the user guide's section for a page, with what the design says
// of that page for the caller; the routes; the guide's Markdown made safe.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { HelpService } from "../src/HelpService.ts";
import { UserGuide } from "../src/UserGuide.ts";
import { MarkdownRenderer } from "../src/MarkdownRenderer.ts";
import { HelpRoutes } from "../src/node/HelpRoutes.ts";

const design = {
  type: "capability-design", capability: "work",
  entities: {
    Case: {
      title: "Case", description: "A business situation.",
      attributes: {
        title: { title: "Title", description: "What the case is about.", businessType: "string", nullable: false },
        status: { title: "Status", businessType: "enum", values: ["open", "closed"], nullable: false },
      },
      relationships: { owner: { title: "Owner", references: "Employee", nullable: true } },
      operations: {
        create: { title: "Open a case", enforces: [{ rule: "case-has-owner" }] },
        close: { title: "Close the case", enforces: [{ rule: "no-open-tasks" }] },
        read: {},
      },
    },
  },
  rules: {
    "case-has-owner": { title: "Case has an owner", text: "A case is opened with its owner.", message: "Name the case's owner.", entity: "Case", kind: "precondition" },
    "no-open-tasks": { title: "No open tasks", text: "A case closes once its tasks are done.", message: "Finish or cancel its tasks first.", entity: "Case", kind: "precondition" },
    "title-unique": { title: "Title unique", text: "No two cases share a title.", message: "Another case has this title.", entity: "Case", kind: "unique" },
  },
  pages: {
    cases: { title: "Cases", route: "/cases", entity: "Case", roles: ["coordinator", "viewer"], fields: ["title", "status"], actions: ["Case.create"], links: ["case", "admin"] },
    "case-new": { title: "New case", route: "/cases/new", entity: "Case", roles: ["coordinator"], fields: ["title"], actions: ["Case.create"] },
    case: { title: "Case", route: "/cases/:id", entity: "Case", roles: ["coordinator", "viewer"], fields: ["title", "owner", "status"], actions: ["Case.close"] },
    admin: { title: "Administration", route: "/admin", roles: ["administrator"], fields: [], actions: [] },
  },
};
const authorization = { roles: { coordinator: { title: "Coordinator" } }, Case: { create: ["coordinator"], close: ["coordinator"], read: ["coordinator", "viewer"] } };
const guide = `# User guide

What the application is for.

<a id="cases"></a>
## Cases

The cases you coordinate, newest first. Open one to see its tasks.

![The cases list](screenshots/cases.png)

### Filtering

Type in the search box.

<a id="case"></a>
## A case

Everything about one case. **Close** it once its tasks are done.

## Coordinate case work

The walkthrough.
`;

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mde-help-"));
  fs.mkdirSync(path.join(dir, "specs", "design", "capabilities", "work"), { recursive: true });
  fs.writeFileSync(path.join(dir, "specs", "design", "capabilities", "work", "design.json"), JSON.stringify(design));
  fs.writeFileSync(path.join(dir, "specs", "design", "authorization.json"), JSON.stringify(authorization));
  fs.mkdirSync(path.join(dir, "app", "docs", "screenshots"), { recursive: true });
  fs.writeFileSync(path.join(dir, "app", "docs", "user-guide.md"), guide);
  fs.writeFileSync(path.join(dir, "app", "docs", "screenshots", "cases.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return dir;
}
const coordinator = { roles: ["coordinator"] }, viewer = { roles: ["viewer"] };

test("online-help/page-section-shown: a page's help is its section of the user guide, to the next heading as high", () => {
  const help = HelpService.forProject(project()).pageHelp("cases", coordinator);
  assert.equal(help.title, "Cases");
  assert.equal(help.guide.title, "Cases");
  assert.match(help.guide.markdown, /newest first/);
  assert.match(help.guide.markdown, /### Filtering/, "a lower heading is part of the section");
  assert.doesNotMatch(help.guide.markdown, /Everything about one case|<a id/, "the next section, and its anchor, are not");
  assert.match(help.guide.html, /<img src="\/help\/files\/screenshots\/cases.png" alt="The cases list">/);
  const sections = UserGuide.parse(guide);
  assert.deepEqual([...sections.keys()], ["cases", "case"]);
  assert.doesNotMatch(sections.get("case").markdown, /walkthrough/, "a section ends at the next heading of its level");
});

test("online-help/follows-the-page: a route is its designed page; a fixed part wins over a parameter", () => {
  const help = HelpService.forProject(project());
  assert.equal(help.routeHelp("/cases/123?tab=tasks", coordinator).page, "case");
  assert.equal(help.routeHelp("/cases/new", coordinator).page, "case-new");
  assert.equal(help.routeHelp("/cases/", coordinator).page, "cases");
  assert.equal(help.routeHelp("/nowhere", coordinator), null);
  assert.equal(help.routeHelp("/cases/new", coordinator).guide, null, "a page with no section has the design's part alone");
});

test("online-help/design-facts-match: the fields, actions and rules are the design's", () => {
  const help = HelpService.forProject(project()).pageHelp("case", coordinator);
  assert.deepEqual(help.fields.map((f) => [f.name, f.title, f.required]), [["title", "Title", true], ["owner", "Owner", false], ["status", "Status", true]]);
  assert.equal(help.fields[0].description, "What the case is about.");
  assert.deepEqual(help.fields[2].values, ["open", "closed"]);
  assert.deepEqual(help.actions, [{ action: "Case.close", title: "Close the case" }]);
  assert.deepEqual(HelpService.forProject(project()).pageHelp("case-new", coordinator).actions, [{ action: "Case.create", title: "Open a case" }]);
  assert.deepEqual(help.rules, [{ id: "no-open-tasks", title: "No open tasks", statement: "A case closes once its tasks are done.", message: "Finish or cancel its tasks first." }]);
  const create = HelpService.forProject(project()).pageHelp("cases", coordinator);
  assert.deepEqual(create.rules.map((r) => r.id), ["case-has-owner", "title-unique"], "a write also meets its entity's constraints and uniqueness");
});

test("online-help/only-what-you-may: actions the caller's roles do not grant, pages they may not open, are left out", () => {
  const help = HelpService.forProject(project());
  const asViewer = help.pageHelp("cases", viewer);
  assert.deepEqual(asViewer.actions, [], "a viewer may not open a case");
  assert.deepEqual(asViewer.rules, [], "nor meet its rules");
  assert.deepEqual(asViewer.links.map((l) => l.page), ["case"], "nor go to a page their roles do not open");
  assert.equal(help.pageHelp("admin", viewer), null);
  assert.equal(help.pageHelp("cases", null), null, "no one logged in: a page with roles has no help");
  assert.equal(help.pageHelp("admin", { roles: [], all: true }).title, "Administration", "the system, the Workbench: everything");
});

test("the guide's Markdown is made safe: no script, no javascript: links", () => {
  const html = new MarkdownRenderer().render("<script>alert(1)</script>\n\n[click](javascript:alert(1)) and ![x](data:image/png;base64,AA) **bold** `code` *it*\n\n- one\n- two");
  assert.doesNotMatch(html, /<script|javascript:|data:/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>bold<\/strong> <code>code<\/code> <em>it<\/em>/);
  assert.match(html, /<ul>\n<li>one<\/li>\n<li>two<\/li>\n<\/ul>/);
});

test("the routes: by route, by page, the guide's images and nothing outside its folder", async () => {
  const dir = project();
  const routes = new HelpRoutes(HelpService.forProject(dir), { docsDir: HelpService.docsDir(dir), callerOf: (req) => ({ roles: [String(req.headers["x-role"] ?? "")] }) });
  const server = http.createServer((req, res) => { routes.handle(req, res).then((handled) => { if (!handled) { res.statusCode = 418; res.end(); } }); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const byRoute = await fetch(`${base}/help/route?path=/cases/7`, { headers: { "x-role": "coordinator" } });
    assert.equal(byRoute.status, 200);
    assert.equal((await byRoute.json()).page, "case");
    assert.equal((await fetch(`${base}/help/page/admin`, { headers: { "x-role": "viewer" } })).status, 404);
    const image = await fetch(`${base}/help/files/screenshots/cases.png`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.equal((await fetch(`${base}/help/files/..%2F..%2Fspecs%2Fdesign%2Fauthorization.json`)).status, 404);
    assert.equal((await fetch(`${base}/help/files/user-guide.md`)).status, 404, "only images");
    assert.equal((await fetch(`${base}/api/Case`)).status, 418, "not a help route: left to the server");
  } finally { server.close(); }
});

test("the guide is read again when it changes", async () => {
  const dir = project();
  const help = HelpService.forProject(dir);
  assert.match(help.pageHelp("cases", coordinator).guide.markdown, /newest first/);
  const file = path.join(dir, "app", "docs", "user-guide.md");
  fs.writeFileSync(file, guide.replace("newest first", "oldest first"));
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(file, later, later);
  assert.match(help.pageHelp("cases", coordinator).guide.markdown, /oldest first/);
});
