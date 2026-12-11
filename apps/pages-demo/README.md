# pages-demo

The framework's pages and their designer, running in an application. This is hr-runtime's design (copied from
`samples/hr-runtime`: `specs/`, its Entity Classes in `app/backend/`, its seed) on the starter's files
(`mde init --stack mde-runtime`). The pages are `@omnibuilder/pages`' `<RuntimeApp />`: a profile page per entity, drawn
by convention, plus three pages of its own that show the framework being extended (`app/frontend/src/extensions/`):

- **Work board:** the Filter panel's quick search, status chips and More ▾ over a Kanban of work items. Drag a card to
  another lane to complete, cancel or reopen it.
- **Staffing:** assignment requests as a Kanban of their approval steps, and on a Gantt chart. Drag a bar to move its
  dates, or its right end to change the end; then **Save**.
- **Project plan:** the projects, and who is on them, on Gantt charts.

The Kanban (`Board`) and the Gantt chart (`Gantt`) are panel types this application registers
(`Extensions.shared.add`); the framework doesn't have them. See mde `specs/design/framework/pages-extensions.md`.

```
npm install        (here, once)
npm start          (mdex-app start: http://127.0.0.1:3094)
npm stop
```

- **No logins** (`AUTH_MODE=none`): `?role=<role>` says who is acting, such as `?role=hrAdministrator`.
- **Design a page:** View ▾ → **Design this page…**. Arrange, resize or add panels, then **Save**. The layout is
  written to `specs/design/ui.json` under `layouts` and shown to everyone. **Back to the original** removes it.
- The design is a copy: change it here freely. `npm run reset` starts again from the seed (stop the application first;
  the seed has more work items, requests and assignments than an older `app/data/data.json`);
  delete `specs/design/ui.json` to forget every saved layout.
- **Under the hood** is in the Workbench, in its App view: the server, the APIs, the meta model, and each page's
  data map, panels, APIs and data. The App view also starts, restarts and stops the application.
