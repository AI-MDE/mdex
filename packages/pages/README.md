# @omnibuilder/pages: the framework's pages

The MDE framework's pages, beside the runtime (`@omnibuilder/runtime`), authentication (`@omnibuilder/auth`) and
online help (`@omnibuilder/help`) in this repository. It was `c:\mde\page-framework` until 0.1.0; its Git history is there.

- **On the runtime:** `<RuntimeApp />` (`@omnibuilder/pages/react`) draws an application from the runtime's model, with
  no page written: a profile page for each root entity. `mde init --stack mde-runtime` puts it in the application's
  `main.tsx`.
- **Written pages:** pages as JSON on a layout tree, checked against the model, one orchestrator per page, and a
  designer (`docs/layout.md`).

`npm test` runs the framework's tests, one of them against the runtime's model (`test/runtime-contract.test.mjs`).
`npm run dev` opens the development sample, MDE's HR demo (`c:\mde\hrdemo`) and its Employee Directory
(http://localhost:5181/). The sample (`samples/`) is not published.

| | |
|---|---|
| `samples/hrdemo/model.json` | The model, read from the HR demo's specs (`npm run model:hrdemo`): entities, properties with kind and role, statuses, operations and roles. Stands in for the runtime's `GET /model`. |
| `samples/hrdemo/pages/employee-directory.page.json` | The Employee Directory (its spec: hrdemo `specs/design/UI/pages/employee-directory.md`) as JSON: the context, four panels each with its DataView (`from`, `where`, `each`, `select`: a field and the property it shows), the blocks on the 12-column grid. |
| `samples/hrdemo/data/employee-directory.json` | The page data as one GET would give it, in the HR demo API's own shape. |
| `docs/layout.md` | **The layout model**: one split tree, MDEX's layout spec merged with OWF's page decisions (B1–B58), each marked carried, changed or dropped. |
| `src/tree.js` | The layout tree: its rules and every change (split, add a sibling, remove, unsplit, resize, swap, place, dock), undo, a person's own layout. |
| `src/from-grid.js` | An OWF grid page as a tree: all five of OWF's grid pages convert. |
| `src/check.js` | A page checked before it opens: its layout tree, panels against the model, bindings against the context and the data. |
| `src/controls.js` | What a panel draws for a field, from its property's role. |
| `src/react/Designer.jsx`, `src/server/pages-store.js` | The page designer (docs/layout.md §5): Design this page, every change of the tree, undo, Save for everyone (checked on the server), Back to the original. |
| `src/sources.js` | Where the page data comes from: the sample in memory, or the HR demo's API (`?source=api`, its server on :3001). A source may read a list a page at a time (`readPage`, `readOne`, `capabilities`); `pageQuery` answers a page query over records in memory. The sample pages the employee list with `?paged=<n>`. |
| `src/react/` | `usePage` (the orchestrator in React, the context in the address, back and forward), `Page` and `Layout` (the tree drawn; a person's boundary drags and swaps kept in the browser, Reset layout), the generic `List` and `Detail`, `Field` (a value drawn by its role). |
| `src/orchestrator.js` | One per page: the context in the address (chosen records and plain values, `set`), one read of the page data, each panel's part (sorted, searched, a page at a time for a panel with `read: { pageSize }`), operations then a read again. |
| `src/runtime/` | **On the MDE runtime** (mdex `@omnibuilder/runtime`), with no page written:
- `RuntimeModel` turns the runtime's `GET /model` into this framework's model.
- `ProfilePages` gives a profile page for each root entity, one that is not a composition child: its list, the chosen record, and the records that refer to it, with composition children edited in place.
- `RuntimeSource` uses the runtime's one REST API as the pages' source.
- `Extensions` (`src/extensions.js`) is where an application adds to the framework: panel types, controls, operation forms, page templates (`templatePages`, the built-in dashboards and profiles first) and pages of its own.

Imported as `@omnibuilder/pages/runtime`. |
| `src/react/RuntimeApp.jsx` | A whole application on the runtime: its model, its profile pages, a menu of those the person may read in a panel on the left (the person at its top: Sign out, or with no logins the role to act as; « folds it to a rail of icons; a strip on a narrow screen), and their roles (`/auth/me`, or `?role=` with no logins). Imported as `@omnibuilder/pages/react`. It is what `mde init --stack mde-runtime` puts in an application's `main.tsx`. |

`npm test`: 37 tests, Node only. `npm run test:ui`: 15 in a browser: the live page's controls (fold, maximize and Esc, the … menu, View ▾, auto-hide strip, an upright strip, a height, a count, columns hidden, moved and resized, ⇄), tabs on the address, panels together; the designer's split, place, add, remove, a refused change, undo and redo, swap, dock, save for everyone, back to the original, a boundary undone; and (Playwright): opened, a row chosen and back, by its address, search, save, a status changed, a refused action, the whole layout (no block over another), a person's resize and swap kept after a reload and reset.

## Found in the HR demo, on the way

- Its specs use two vocabularies for roles (`governed-value` and `status`, `schedule` and `lifecycle`) and two for the
  operations table (`Operation`/`Permitted Roles` and `Operation id`/`Roles permitted`). controls.js reads both; the specs should use one.
- `Department Manager` and a review's `Reviewer` do not name their entity (`entity: null` in the model).
- The API names fields its own way (`preferredName` for the model's Full Name; assignments name the employee, not their id):
  the page's DataViews map them. There is no one GET for a page's data yet: the hand-written page makes four calls.

- The HR demo's database is half migrated (its API: `relation "departments" does not exist`; hrdemo has uncommitted
  migrations), so `?source=api` is written but not yet run against it.

## Next

`?source=api` against the HR demo once its database is migrated, beside its hand-written page; a second page pattern
(Parent–Children); then a second model from another field, with no code written for it.
