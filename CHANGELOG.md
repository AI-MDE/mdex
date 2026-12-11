# mdex changelog

Changes to the packages in this repository, newest first. Each package's version is in its
`package.json`. Earlier changes are in the Git history and the runtime overview's status
(`docs/runtime-application-architecture.md` §25).

## @omnibuilder/runtime 0.27.9 (2026-12-11)

- **The catalogs, as OWF keeps them** ([AGENTS.md](AGENTS.md)): [features.yml](features.yml) (what the packages do) and [rules.yml](rules.yml) (how they behave, one rule each), kept with every change. `Catalog` (`@omnibuilder/runtime/testing`) checks them against the files and the tests (`@holds:<id>`, `@never:<id>` in a test's title), from a test of the project's own: `test/catalog.test.js` here, the tools' too. Tests for the design's faults (stop, leave-out), value names and blocked ports, tagged with their rules.

## @omnibuilder/pages 0.28.6 (2026-12-11)

- **A panel kept in a sequence** (`sequence`: the attribute that orders its records, such as sequence_no). It opens in that order (a tree: children within their parent) until the person sorts by a column. Whoever may update its records moves one up or down (↑ ↓, `page.move`): the two values swapped when they differ, else the siblings numbered 1, 2, 3. In a tree, a record is dragged onto another to go under it, or onto the space below for the top level (`page.reparent`): its children follow, it goes last among its new siblings, and never under itself or a descendant. Each is an edit in the draft, written by Save through the entity's update. Profile pages take it from the entity's page file (`profile.sequence`), for the entity's own list or tree and for every related list of it. Tests: test/sequence.test.mjs.

## @omnibuilder/runtime 0.27.8 (2026-12-11)

- **`profile.sequence`** in a page's file (ui.schema.json): the attribute that keeps the entity's records in order; one the entity doesn't have is a fault (left out with `MODEL_ERROR=leave-out`).

## @omnibuilder/pages 0.28.5 (2026-12-11)

- **An enum's codes shown by their names.** With the design's `valueNames`, an enum's badge, its choice in a form, its filter and its chart show each value's name (`Adopted`) while the code (`Adpt`) is what is kept and sent; `controlFor` gives such a property `choices` (`{ value, label }`). Without names, the value itself, as before.

## @omnibuilder/runtime 0.27.7 (2026-12-11)

- **Codes and their names (`valueNames`).** An enum attribute may name each of its values (`"valueNames": { "Adpt": "Adopted" }`, capability-design.schema.json); the model carries them to the pages. A name for a value the attribute doesn't declare is a fault (left out with `MODEL_ERROR=leave-out`). The requirements reader takes `enum(Adpt = Adopted, …)`.
- **`MODEL_ERROR=stop` stops again.** In 0.27.6 a parameter of `loadModel`'s fault helper shadowed the setting, so every fault left its part out whatever `MODEL_ERROR` said, and `mde verify` and `mde prepare` passed faulty designs.

## @omnibuilder/runtime 0.27.6 (2026-12-11)

- **`MODEL_ERROR`: a faulty design starts without its faulty parts.** `leave-out` (the default, but with `NODE_ENV=production`) or `stop` (`OnModelError`). With `leave-out`, each fault leaves out only the part it is in, and nothing is guessed: a use case, page or entity that fails the schema; a reference to an entity not designed; an operation whose transition or enforced rule is faulty (never run without it); an attribute beside the relationship in the same column; a menu entry, profile field, layout or measure naming what isn't there; an access-control entry that isn't valid. An entity the Authorization leaves out is closed to every role, never opened. The faults are logged at start and in `/health` (`modelErrors`); `loadModel` and `UiDefinition.load` called without it (verify, prepare) still stop on every fault.

## @omnibuilder/runtime 0.27.5 (2026-12-11)

- **Two more designs refused at load, with the reason.** A transition from or to a state the entity doesn't declare (`"from": "Planned, Active"`, a state of that name: the operation was never offered). Two fields stored in one column (a foreign key kept as an attribute beside its relationship: every record was refused with "multiple assignments to same column").

## @omnibuilder/runtime 0.27.4 (2026-12-11)

- **A port browsers refuse is refused at start.** `MDE_RUNTIME_PORT` on one of the Fetch standard's blocked ports (4045, 6000, 6665–6669 …) started an application no browser could open and whose health check (Node's fetch) always failed, so the App Runner stopped it as unhealthy after a minute. `Config` now refuses it with the reason and a port to use (`BlockedPorts`, exported from `@omnibuilder/runtime/app`).

## @omnibuilder/runtime 0.27.3 (2026-12-11)

- **The App Runner reads the application's port each time.** `AppRunner` read `.env` once, when made, so a Workbench that held one kept the old port (3092) after `MDE_RUNTIME_PORT` changed; its settings are now read on each use.

## @omnibuilder/runtime 0.27.2 (2026-12-11)

- **Send to the agent writes to the notes folder `mde.json` names** (`notes`; left out, `<work>/notes`), as the agent and the Workbench read it (Method 0.7.25); it used to be `work/notes` always.

## @omnibuilder/pages 0.28.4 (2026-12-11)

- **A page no longer asks for a list the person may not read** (found by `mde check-app`: the people manager's Employee page asked for the assignments, refused 403, for a tab it didn't show). `RuntimeSource.forPage` takes `mayRead` (`RuntimeApp`: the model's `list` grant for the person's roles; a super-user reads all) and leaves such a list out, as a refused read was.

## @omnibuilder/runtime 0.27.1, pages 0.28.3 (2026-12-11)

- **The labels are the author's** (Method 0.7.19). The runtime reads an entity's `name` and `plural` from its requirements' front matter as its `title` and `plural`, and each operation's bold name as its `title`, as written; none written, none made up. The pages label an operation's button with its name (the toolbar, a row, the details), else its identifier.

## @omnibuilder/pages 0.28.2 (2026-12-11)

- **A state change is offered only from the states it leaves** (Ralph, the insurance prototype: *Submit* showed on a claim already under assessment). The model's transitions (`from`, `to`, the operation) now decide, as well as the roles: a transition's button is left out of a record's details and its row actions unless the record's state is one it leaves (exactly as the transitions name it: nothing matched loosely). An application's `authorize` is still asked as before; the runtime still refuses a transition from another state.

## @omnibuilder/runtime 0.27.0, pages 0.28.1 (2026-12-11)

- **One file per page** (Ralph: "I don't like the notion that one file ui.json holds specs for all pages"). `specs/design/ui.json` keeps the application's `style` and `navigation`; each page the conventions don't give as it is has its own file, `specs/design/pages/<page id>.json` (`ui.schema.json`'s `$defs/pageFile`): a profile page's `entity` and `profile` overrides (named after its entity: `employee.json`), a dashboard or a page of the application's own (`page`), and the layout its designer saved (`layout`, `panels`). The runtime composes them into the same definition as before, served at `/meta/ui`, so the pages read it unchanged (`UiFiles.ts`). The designer saves into the page's file, and removes the file when nothing is left in it. Any file changing is read again without a restart. `UiFiles.split` turns an old single `ui.json` into the files: pages-demo is converted.
- **An application from before:** its `ui.json` with `profiles`, `pages` or `layouts` no longer loads ("has an unexpected …"); split it into the files (its agent, from Method 0.7.16).

## @omnibuilder/pages 0.28.0 (2026-12-11)

- **The menu panel resizes, and folds and opens more easily** (Ralph). Its right edge drags it wider or narrower (180 to 420 px; a double click: back to 232), kept in this browser; the « / » button is drawn as a button; folded to a rail, a click on its empty space opens it again (a page's icon still goes to that page).

## @omnibuilder/runtime 0.26.2 (2026-12-11)

- **A change to `ui.json` shows without a restart** (req-only: the agent made a field read-only in the design, and the running application kept showing it editable). The UI definition is read again when the file changes on disk, before the next answer about the UI (`/meta/ui`, its catalog, a layout saved), checked as at start; a change that doesn't load is logged and the last good one kept (`UiDefinition.refresh`).

## @omnibuilder/pages 0.27.0 (2026-12-11)

- **The notes' list is a panel of the layout** (Ralph): opened from the count in a page's header, it docks beside the page, which makes room for it, instead of floating over it. Its left edge drags it wider or narrower (260 to 760 px), a double click puts it back to 380, and the width is kept in this browser. On a narrow screen it takes the lower half. `RuntimeApp`'s dock (`runtime-dock`, offered to the Share component through `ShareContext`'s `dock`); outside `RuntimeApp` the list floats as before.

## @omnibuilder/runtime 0.26.1 (2026-12-11)

- **An application that doesn't start says why.** The App Runner (`npm start`, `mde prepare`'s dry run) used to say only "did not become healthy; see app/logs/app.log"; it now quotes what the application wrote while starting (the last 20 lines), such as the design problems it refused to start with.

## @omnibuilder/runtime 0.25.0, pages 0.26.0, auth 0.5.0, help 0.2.0 (2026-12-10)

- **The packages are `@omnibuilder/*`** (were `@ai-mde/*`), for publishing on npm with the CLI, `@omnibuilder/mde` (mde tools 0.4.83), so an application starts with `npx @omnibuilder/mde init <name>`. Every import, the starter (a new application's `package.json` names them by version when the framework is not used from this repository), the apps and the docs use the new names. Each package publishes publicly (`publishConfig`); its `prepack` already points `exports` and `bin` at its built `dist/`.
- **An application from before:** change its `@ai-mde/...` imports and dependencies to `@omnibuilder/...` and run `npm install`.

## @ai-mde/pages 0.25.0, @ai-mde/runtime 0.24.0 (2026-12-10)

**The Share component** (Ralph; mde `specs/design/framework/share-component.md`): from any page, a person leaves a note, sends a message, or shares the page or a record. It realizes the Method's `annotations`, `messaging` and `sharing` (Method 0.7.11).

- **The pages** (`react/Share.jsx`, `react/Inbox.jsx`, `src/share.js`, `src/anchor.js`, `src/localNotes.js`):
  - a **Share** button in every page's header, beside Save: **Note**, **Message**, **Share**;
  - **a note** is a thread: on the page, on the record shown, or on an element (**Point at something**: the page dims, a click picks it), with a screenshot if wanted, private or shared. Others reply; anyone who sees it resolves or reopens it; a comment's author edits or deletes it. A numbered marker sits on each anchored element, a count in the header opens the page's threads, and a record's threads show under its details. **Send to the agent** hands it to the project's AI; its answer comes back as a reply;
  - **a message** goes to team members found by name, about this page, this record or nothing; **a share** sends the page as it is now, or the record, with a note. The recipient sees only what their own role allows;
  - **Messages** in the menu, with the number unread: what was sent to the person (opening one marks it read; its link opens the page) and what they sent;
  - with no logins, **Note** only, kept in the browser;
  - the anchoring (`@ai-mde/pages/anchor`): an element by its id, then its `data-testid`, then its DOM path; the Workbench uses it too.
- **The runtime** (`src/share/`, `http/ShareRoutes.ts`): `GET /api/share`, `/api/annotations` (threads, comments, resolve, the screenshot, `/agent`), `GET /api/people`, `/api/messages`, as the signed-in person. Kept beside the users in the store's transactions: JSON documents, or PostgreSQL tables `mde_annotations`, `mde_annotation_comments`, `mde_messages`, `mde_message_recipients`; screenshots as files under `app/data/screenshots/`. Each note and message carries its correlation ID. On by default; an application turns one off in its design catalog (`"features": { "messaging": { "enabled": false } }`); `404` when off or with no logins. `Store` gains `removeDocument`.
- Tests: `runtime/test/share.test.js` (JSON; PostgreSQL too with `MDE_TEST_DATABASE_URL`), `pages/test/ui/share.test.mjs`.

## @ai-mde/pages 0.24.0 (2026-12-10)

- **The person's colours: a theme picker at the bottom of the menu** (Ralph). Six themes, a swatch each: Forest (the default, as before), Ocean, Graphite, Plum, Sand and Light. ↺ goes back to the application's own (`ui.json` `style.accent`). Folded to a rail, one swatch goes to the next theme.
  - A theme colours the menu panel (its ground, text, quieter text, hover), the accent (the chosen page, the current step, links) and the step navigator's bar.
  - It's kept in this browser (`THEMES` in `RuntimeApp.jsx`; the CSS takes `--side-bg`, `--side-fg`, `--side-muted`, `--side-hover`, `--accent`).
- The use case guide and the step navigator are drawn in the app's colours: plain text buttons, the current one in the accent.

## @ai-mde/pages 0.23.0 (2026-12-10)

- **The use case being followed stays in view** (Ralph). A step's link in "How do I…", or its "Follow these steps", starts following that use case. A small box at the bottom right of every page then:
  - lists its steps, the one the person is at marked and those before it ticked;
  - names the next one;
  - goes back to any step on a click (its page, when it has one);
  - folds small; × or "Done" stops following.
  - moves: drag it by its title bar; where it's put is kept in this browser, and a double click on the bar puts it back in the corner.

  It's kept for the browser tab (`sessionStorage`), so it survives moving between pages and a reload. Nothing is checked or run: it's a reminder (`UseCaseTrail` in `react/UseCaseGuide.jsx`; `trail`, `follow`, `at`, `stop` in `src/useCases.js`).

## @ai-mde/pages 0.22.0 (2026-12-10)

- **A folded panel still shows its key value in its title bar** (Ralph), so the page stays usable with the panel small:
  - a list or tree that chooses a record folds to a **dropdown** of its records, by label (choose a project, an employee): choosing one works as a click on its row;
  - a record's details fold to the **chosen record's label** (the employee's name).

  A panel's spec says `folded: false` for nothing. The dropdown and label take clicks without unfolding the panel (`Page.jsx` `foldedSummary`, `TitleBar`'s `summary`).

## @ai-mde/pages 0.21.0 (2026-12-10)

- **"How do I…": the application's use cases, as a guide beside its pages** (`react/UseCaseGuide.jsx`, the logic in `src/useCases.js`). A page of the framework's own, at the end of every role's menu.
  - It lists the use cases whose actors name one of the person's roles (`GET /use-cases`, as the runtime already serves them).
  - One chosen shows its goal, actors, preconditions, steps, alternatives and outcome.
  - **Each step links to the page that does it**, through the page catalog, for this person: a step's own operations when the use case lists them under it; else the invoked operations its words name (the entity, possessive or not, a compound one over its parts; each verb it says; a transition by its name).
  - The person does the work on the page itself: nothing here runs anything.
  - Tried on req's "Maintain employee profile": its six steps each link to the right page.

## @ai-mde/pages 0.20.0, @ai-mde/runtime 0.23.0 (2026-12-10)

The UI framework (`@ai-mde/pages`) is now this work's, owned from 2026-12-10. Spec: mde `specs/design/framework/ui-tree-and-system-fields.md`.

- **A tree for nested records** (projects with sub-projects). An entity that applies `hierarchy`, or refers to its own kind, gets its profile page's list drawn as a **Tree** panel (`react/TreePanel.jsx`, a built-in panel type with a `parent` option):
  - each record under its parent;
  - folding (kept per page), the number under each;
  - "＋" adds one under a node;
  - a search keeps the matches and the branches leading to them;
  - choosing a node chooses the record.

  `ui.json`'s `profiles.<Entity>.view: "list"` keeps the flat list (the runtime's ui schema takes `view`). The forest is `src/nesting.js`.
- **System fields read-only:** a generated key, a `generated` or `readOnly` attribute, and a Feature's (audit times, `version`) are `system` (`RuntimeModel`):
  - never an input, on a new record too; shown muted with a lock, "set when saved" before a save;
  - never sent in a create or update, whatever the draft holds.

  A key a person gives is still theirs to give on a new record.
- **The runtime realizes `hierarchy`** (`HierarchyFeature`):
  - a record placed under itself or a descendant is refused (`no-cycle`);
  - `maxDepth`, counting the moved subtree;
  - `deleteWithChildren`: refuse (the default), cascade or reparent.
- **pages-demo:** `Project` gains `parent` and applies `hierarchy`; the seed has sub-projects two levels deep (`npm run reset` to see them).

## @ai-mde/pages 0.19.0 (2026-12-10)

- **A correlation ID with every call to the runtime** (runtime 0.22.0; asked by Ralph): one ID per user action, sent as
  `X-Correlation-Id` on every call that action makes, so one click can be followed through every tier.
  - The actions: the application's load (`/model`, `/meta`, `/meta/ui`, its catalog, `/auth/me`: one ID), a page's
    read, a Save (every create, update and remove, and the read after it: one ID), an operation run (it and the read
    after it), a paged read, a record read alone, a layout saved, Sign out.
  - The orchestrator makes the ID (`src/correlation.js`) and gives it to the source as a last argument:
    `read(data, { correlationId })`, `operate(op, args, { correlationId })`, `readPage(from, q, { correlationId })`,
    `readOne(from, key, { correlationId })`. A source that ignores it works as before. `RuntimeSource` sends it, and
    keeps it with each call in `calls`.
  - An error keeps the runtime's ID (the refusal's body `correlationId`, else the `X-Correlation-Id` header, else the
    one sent). The page shows it small after the message, selected whole by a click (`Ref.jsx`): a Save or operation
    refused, a page that could not be read, a paged panel's error, the application's load. A layout save refused
    names it in its problems.
- Tests: `test/correlation.test.mjs` (4); `test/ui/runtime-menu.test.mjs` (2 more: the load's calls under one ID and
  a failed load's ID shown; a refused Save's ID shown, its calls and the read after it under one ID).

## @ai-mde/pages 0.18.1 (2026-12-10)

- **A page's icon in the menu is ui.json's** (asked by Ralph): an optional `icon` on a profile (`profiles.<Entity>`), a
  dashboard or a page, a symbol or an emoji of up to 8 characters. A page with none shows its title's initial; none is
  ever chosen from the page's name. ProfilePages and DashboardPages carry it, and RuntimeApp also reads it from ui.json
  for an application's own pages. Tests: runtime.test.mjs (1), runtime-menu.test.mjs.
- **The runtime's `schemas/ui.schema.json` takes `icon`**, and its JSON Schema checker now honours `maxLength`
  (counted in characters). This ships with the next runtime release. Test: ui-definition.test.js (1).
- docs/building-an-application.md: `icon` in ui.json.

## @ai-mde/pages 0.18.0 (2026-12-10)

- **RuntimeApp's menu is a panel on the left** (asked by Ralph: like HR-Prototype's), in place of the row of buttons
  across the top; the page is to its right.
  - At its top: the application's name (`/meta`'s `application`), then the person: a round avatar with their initial,
    their name (`/auth/me`) and role. With logins, Sign out (POST `/auth/logout`). With no logins, the role to act as
    is chosen here (the super-user's offered too); the Act as page is still the start when no role is named.
  - Then the role's pages, in the same order as before, each a link with its icon (a page's `icon`) or its initial.
    The page shown is marked in the application's accent (ui.json `style.accent`).
  - « folds it to a 56px rail: the avatar and the icons, each page's title as its tooltip. The choice is kept in this
    browser (`mde.pages.menu.rail`); » opens it. Under 650px wide it is a strip across the top.
  - Unchanged: who sees which pages, the page, its designer and help.
- `web/runtime.html` draws RuntimeApp against a runtime the browser tests answer; `test/ui/runtime-menu.test.mjs` (3).

## @ai-mde/runtime 0.22.0, @ai-mde/auth 0.4.0 (2026-12-10)

**PostgreSQL, relational throughout** (mde `specs/architecture/mdx-persistence-stacks.md`):

- **MDX's own data in tables of its own** (`store/PostgresDocuments.ts`), never a generic document table (`mde_documents` is gone):
  - the users: `mde_users`, `mde_users_roles`, `mde_users_links`, `mde_users_link_roles`. This is `@ai-mde/auth`'s `PgUserStore` (0.4.0), now relational and with no JSON, one schema for MDX and any backend;
  - the business events: `mde_events`, a row each with its columns and the whole message in `jsonb`; their subscriptions, deliveries and attempts are rows;
  - the audit history: `mde_history` gains a key; the record as it was is kept whole in `jsonb`.
- **The application's migrations applied at start:** `app/migrations/*.sql` not yet applied, in name order, each in its own transaction, recorded in `mde_migrations`. A failing one stops the start, naming it.
- **The seed on PostgreSQL:** when every entity's table is empty, `load()` says so and `seed.json` is loaded, as on the JSON store. `Store.load()` may be async.
- **The test runner** empties MDX's own tables between scenarios instead of dropping the history.
- **The skeleton** gains its migration (`apps/skeleton/app/migrations/001_notebooks.sql`). Its 8 tests pass on PostgreSQL, logins included (run by `mde prepare`'s smoke step).
- Tried on a copy of a requirements-only prototype (req2): migrated, seeded, read and changed through the API, the rows in the tables.

**The correlation ID, end to end (server and starter):**

- **The server takes the client's ID:** `X-Correlation-Id` (letters, digits, `.` `_` `:` `-`, up to 128), else a W3C `traceparent`'s trace id. With neither it makes its own. It's returned on every answer (`X-Correlation-Id`, exposed to CORS) and in every refusal's and fault's body (`correlationId`).
- **It is already in** the log lines and the business events. It's now also in the audit history (`HistoryEvent.correlationId`; `mde_history.correlation_id`, indexed).
- **The starter's `api.ts`** sends one with every call, and its `ApiError` carries it back.
- `@ai-mde/pages` is asked to do the same, one ID per user action.

## @ai-mde/runtime 0.21.2 (2026-12-10)

- **An attribute's label is the business name its requirements give** (the attributes table's Name column, Method 0.7.8), when the runtime reads an entity from the requirements with no design yet. None is derived from the identifier: a missing name shows the identifier, and `mde verify` reports it.
- **A page's `icon` in `ui.json`** (for @ai-mde/pages 0.18.1's menu): optional on `profiles.<Entity>`, a dashboard and a page, 1 to 8 characters, written by whoever designs the UI and never chosen by the runtime (`$defs.icon` in `schemas/ui.schema.json`, `icon?` in `UiDefinition.ts`). The JSON Schema validator honours `maxLength`, counted in characters.

## @ai-mde/pages 0.17.3 (2026-12-10)

- **Help: one "?" per panel, on its title bar** (asked by Ralph: a "?" beside everything was too much). No "?" beside
  a field's label, a column heading, a filter or a More field. The title bar's "?" opens a note: the entity's
  description, then each field the panel shows that the model describes, as "label: description". A panel with nothing
  described has no "?". As before: `"addons": { "help": false }` turns it off, the "?" neither folds nor sorts, Esc or
  a click outside closes it. The orchestrator still gives each field its `help`; only the drawing changed.
- The sample with `?help=1` describes the employee and two of its fields; `test/ui/help.test.mjs` (2).

## @ai-mde/runtime 0.21.1 (2026-12-10)

- **`AppRunner.build({ capture: true })`:** the build's output is kept, and a failure's error says why, with Vite's
  error line itself (colours, its banner and stack frames left out): *The pages did not build: Could not resolve
  "./missing-module.ts" from "app/frontend/src/main.tsx"*. Without `capture`, as before. `mde prepare` uses it.

## apps/skeleton (2026-12-10)

**The skeleton application: the framework's smoke test** (mde `specs/design/tools/prepare.md`). `mde prepare` (tools
0.4.77) copies it into a scratch folder, links the project's installed packages, and runs it before preparing a
project: when it passes, the framework and its install work.

- **One capability, `notebooks`:**
  - `Member`, people who sign in (`user-account`);
  - `Notebook`, Draft → Published, with a constraint;
  - `NotebookPage`, a composition child, with a code rule in an Entity Class;
  - three roles: writer, reader, admin;
  - a seed with an administrator and a reader in `$users`.
- **Tests** (`app/tests/skeleton.test.ts`):
  - health, with the design loaded;
  - a transition;
  - the constraint and the code rule refusing, each naming its rule;
  - the composition's delete;
  - a role refused (403);
  - with logins: a password, a wrong one, no session (401), and a disabled user refused.

  All pass, with logins on and with logins off (the login test skipped).
- Its base files are the runtime's starter (0.21.0).

## @ai-mde/runtime 0.21.0 (2026-12-10)

**The starter declares the Method's script roles, each filled by the App Runner** (Method 0.7.4, the `mdex` Target).
`mde verify` and the Workbench call an application's operations by role (`mde:build`, `mde:test`, …), but the
starter wrote only the App Runner's own names, so agents wrote the roles by hand (one as `mdex-app test`, which
didn't exist), and `mde verify` stopped on the missing ones.

- **The starter's `package.json`:** `mde:install` `npm install`, `mde:build` `mdex-app build`, `mde:test`
  `mdex-app test`, `mde:start` `mdex-app start`, `mde:health` `mdex-app status`, beside the App Runner's own names.
  An application made before this adds the five lines.
- **`mdex-app test`** (new): `app/tests/` against the application already running, starting nothing, as the
  `mde:test` role requires. With `MDE_RESULTS_DIR` set (by `mde verify`), the results also as JUnit XML there
  (`app-tests.xml`). `mdex-app verify` starts the application when it isn't running, then runs the same.
- **`mdex-app build`** records what it built where the `mde:build` role says: `evidence/tests/raw/build.json`
  (`{ "parts": [{ "name": "pages", "output": "app/frontend/dist", "files": N }] }`).
- **Tests:** `test/starter.test.js` (the roles). **Docs:** `building-an-application.md`'s commands.

## @ai-mde/pages 0.17.2 (2026-12-09)

**Fix: a paged list's `where` was applied again in the browser** to the page its source had already filtered. A
condition on something the records don't hold, such as OWF's "my cases", which the server decides, then dropped every
record. Now only new records still to be saved are matched against the `where` in the browser. A test in
`test/paging.test.mjs`.

## @ai-mde/pages 0.17.1 (2026-12-09)

**A source that pages by a cursor** (OWF's case list: 50 at a time and a `next`, no total). Its `readPage` may answer
`{ rows, more }` instead of `{ rows, total }`. The pager then moves on while `more` is true and has no Last, and the
title bar shows no count. The source keeps each page's cursor, so previous and next work. A test in
`test/paging.test.mjs`.

## @ai-mde/runtime 0.20.0 (2026-12-09)

**The outbox, refined from OWF** (mde `specs/design/framework/inbox-outbox-policies.md` §1, step 1). The outbox was
OWF's pattern already. It adds:

- **Giving up:** a consumer throws `DeliveryGiveUp` (exported) for a refusal no retry will change, and the delivery
  is `dead` at once, its error `gave up: …`, instead of after the last attempt. Recognised by name too, so a
  consumer's own copy of the package works.
- **Discard:** a failed or dead delivery set aside for good, in the new final state `discarded` (with `discardedAt`).
  It is never tried again and doesn't hold back the subject's later occurrences. The route is
  `POST /events/subscriptions/<id>/deliveries/<event>/discard`, for the administrator, beside retry; the outbox
  interface has `discard()`.
- **The webhook:**
  - it sends the occurrence's `correlationId` as `X-Correlation-Id`;
  - a 4xx answer (but 408 and 429) is given up; 408, 429 and 5xx are retried as before.
- **Tests** in `test/events.test.js`; `docs/business-events.md` §4, §5 and §7.

## @ai-mde/pages 0.17.0 (2026-12-09)

**The rest of the extension points: controls, List hooks, panels that read their own data, page templates and pages
of the application's own** (mde `specs/design/framework/pages-extensions.md`, core 1, the rest of build step 1).

- **Controls are registered** like panel types: `Extensions.shared.add({ controls: [{ name, title, accepts?, default?,
  View, Editor? }] })`.
  - The eight built-ins (text, title, badge, date, number, contact, checkbox, link) are in the registry, their View and
    Editor given by `Field.jsx` and `Input`, so an application's own panel can draw any field as the framework does.
  - `accepts`: `{ kinds?, roles?, types?, controls? }`. Each one given must match the property: its kind, its role,
    its type, the control the model gives it.
  - **A page names another control** for a field: `select: [{ field, property, control: 'avatar' }]`. The view keeps
    the model's control as `given`. The page check refuses a control that isn't registered or doesn't accept the
    field.
  - **`default: true`:** the control draws every field it accepts, unless a page names another.
  - Without an `Editor`, a field with that control is shown read only where it would be edited.
- **List hooks:**
  - `toolbar: [ops]`: operations above the list, for the person's roles.
  - `rowActions: [ops]`: operations on each row, each row's own, through the application's `authorize`. One with
    inputs opens its form above the list, filled from that row. A row's button doesn't choose the row.
  - `empty`: the message when there is nothing.
  - The page check: the operations are the model's, and a list of items has no row actions.
- **`ownData: true`** on a panel type: it reads its own data. The page reads nothing for it, the page check doesn't
  look for its list, `RuntimeSource.forPage` leaves it out, and it is always drawn.
- **Page templates:** `{ name, pages(model, ui) }`. The dashboards and the profiles are the two built-in templates
  (`src/runtime/templates.js`). `RuntimeApp` asks the registry for its pages: the built-ins first, then an
  application's templates, then its own written pages (`pages`). An application may replace a built-in.
  `templatePages(model, ui)` is exported from `@ai-mde/pages/runtime`.
- **Pages of the application's own:** `{ id, title, roles?, Component }`. Each is in `RuntimeApp`'s menu for its
  roles and drawn in the same shell and navigation, with `{ model, roles, origin, headers, navigation }`. It has no
  designer.
- **The sample** with `?hooks=1` has Transfer on each row of the employee list and draws the email by its user name,
  a control it registers.
- **Tests:**
  - `test/extensions.test.mjs`, 6 tests;
  - `test/ui/hooks.test.mjs`, a row's Transfer and the registered control, in a browser.
- **Not yet:**
  - the Workbench still names `ProfilePages` and `DashboardPages` itself;
  - a type's `options` are fields only, not a full JSON Schema;
  - add-ons are not registered.

## @ai-mde/pages 0.16.0 (2026-12-09)

**Operations that ask for input, and authorization the application supplies** (mde
`specs/design/framework/pages-extensions.md`, core 2c and 2d, build step 4).

- **An operation's form.** The model's operations may have `inputs`: `[{ name, property?, required?, title? }]`.
  - **`RuntimeModel`** keeps the runtime's `inputs`, the attributes an operation takes, required as the attribute is.
    They were dropped. On the demo this affects WorkItem reclassify and move, Assignment assign, and Comment add: their
    buttons used to send only the record's id.
  - **The orchestrator:**
    - `form(op, key)`: the inputs as fields, each drawn by its property's control. A link gets the page's lookup and an
      enum gets its values, and each field starts with the record's value. It returns null for an operation that asks
      for nothing.
    - `checkInput(op, values)`: checks that required fields are filled, numbers are numbers, dates are dates, and each
      choice is one of the choices.
    - `run()` refuses input that doesn't pass ("Not sent: …") and sends nothing. The server still validates.
  - **Detail:** an operation with inputs is a button with "…". It opens the form under the actions, says what's
    wrong beside it, and closes when the operation is done ("Transfer: done").
  - **An application's own form:** `Extensions.shared.add({ forms: [{ operation, Component }] })`. The component gets
    `{ page, form, record, submit, cancel }`, and `submit(values)` checks and runs.
  - **The sample's Transfer** asks for a department and a position, both required, and does the transfer.
- **Authorization the application supplies:** `authorize({ roles, entity, operation, record }, byModel)`. It returns
  `true`/`false` or `{ ok, why }`, and `byModel` is what the model's roles say.
  - It is given to `Page` (`authorize`), `RuntimeApp` and `createPage`.
  - It decides each operation, and each record where there is one:
    - a Detail's rights and actions for its record;
    - each list row's edit and remove (`row.may`);
    - `edit`, `remove` and `run`.

    The reason it gives is the page's message.
  - `may(op, key)` asks it.
  - Without it, the model's roles decide, as before. The UI only shows and hides; the server still decides.
- **Tests:**
  - `test/operations.test.mjs`, 5 tests;
  - the Directory's browser test now opens Transfer's form, sends it empty, then fills it in and transfers.
- **Not yet:** the runtime starter's `pages.d.ts` doesn't declare `RuntimeApp`'s `authorize`, so a TypeScript starter
  application can't pass it yet. That is a runtime change.

## @ai-mde/pages 0.15.0 (2026-12-09)

**Values in the page's context, and lists read a page at a time** (mde `specs/design/framework/pages-extensions.md`,
core 2a and 2b, build step 2; the first of what OWF needs).

- **A plain value in the context:** `context.<name>: { value: 'string' | 'date' | 'number' | 'range' | [values] }`.
  - Any panel sets it: `page.set(name, value)`. A list of values refuses any other.
  - A `where` uses it as `'{name}'`, either equal to it or, for a range, inside `"from..to"` (either end may be open).
  - When it's empty, it's no condition. With `required: true`, the panel shows nothing until it's set.
  - It's kept in the address, like a choice.
- **A panel read a page at a time:** `read: { pageSize }` on a List, or on a registered type that draws records.
  - **From a source that can page:** the source reads it with `readPage(from, { offset, limit, filters, search,
    sort })` and returns `{ rows, total }`. The source declares what it can apply with `capabilities: { page, sort,
    search, filters: [ops] }`.
    - The panel's `where`, the filters that apply to it, the quick search and its own search box go to the source
      when it can apply them. Anything it can't is applied to the page it returns.
    - A page the source refuses with 403 hides the panel.
  - **From any other source:** the whole list is read once, as before, and paged in the browser. `RuntimeSource` is
    one of these: the runtime's list route doesn't page yet.
  - **A pager** under the list: first, previous, next, last, "1–50 of 230". The title bar counts every record, not
    just the page shown.
- **The draft is kept across pages.** A change on page 1 is kept while page 2 is shown, and drawn again when page 1
  comes back. The page's one Save sends it, and the pages shown are read again before Save finishes.
- **A chosen record that isn't on the page shown** stays chosen. Its record is read alone (`readOne(from, id)`), so a
  Detail shows it, for example `?case=<id>` on a long list.
- **Sorting moved from the List into the orchestrator:** `view(name, term, sort)`. A paged list is sorted before it's
  cut, by its source when it can. A view without a term or sort uses the panel's last one.
- **`sources.js`:**
  - `pageQuery(records, query)` answers a page query over records in memory.
  - `sampleSource(data, { paged: { lists } })` pages those lists.
  - The sample page takes `?paged=<n>`.
- **The page check:**
  - a context value is of a known kind;
  - `read.pageSize` is more than 0, and not on a Detail or a list of items;
  - a panel can't `choose` a plain value;
  - a paged list isn't looked for in the page's one read.
- **Tests:**
  - `test/paging.test.mjs`, 8 tests;
  - `test/ui/paging.test.mjs`, 3 tests in a browser: the pager, a sort done by the source, a change kept across pages
    and saved.
  - Two tests were out of date and are fixed: the built-in types now include Chart, and the profile's list now shows
    `placed`.

## Docs (2026-12-09)

**`docs/` reviewed against what is built** (runtime 0.19.2, auth 0.3.0, pages 0.17.0). No package changed.

- **`runtime-application-architecture.md`:**
  - the versions;
  - the pages package and the demo, the runner and starter folders, and the new exports;
  - the super-user;
  - the `/meta` routes, and the pages served on the same port (it still said the runtime serves no files);
  - the App Runner in the Workbench section;
  - decisions 10–12 (framework first, `/meta`, the pages);
  - the status table up to 0.19, with process mode on hold.
- **`roadmap.md`:**
  - built recently, up to the pages and the super-user;
  - OpenAPI out of "Now" (built, `/meta/api`);
  - the pages' remaining extension points in (the OWF session is building them);
  - list search split into the browser (built) and the server (to do).
- **`building-an-application.md`:**
  - the design schema's path (`schemas/`, not `contract/`);
  - pages of your own: a page JSON example (checked by `checkPage`), with Filter, Chart, Help and panel types moved
    there from the `ui.json` section, where they don't belong.
- **`start-without-building.md`:** the App Runner (`mdex-app`), how a starter-made application starts.
- **`authentication.md`:** `AUTH_ADMIN_ROLE` and `AUTH_SUPER_USER_ROLE` in the settings; the bypass paragraph corrected
  (only the token, in any mode).
- **Status lines:**
  - `list-search.md`: in part, in the browser;
  - `online-help.md`: the Help add-on;
  - `Process_Management_Architecture.md` and `case-work.md`: process mode on hold, workflow OWF's.
- **`README.md`:** the demo, the runtime's `/meta` and App Runner, and the docs list.

## @ai-mde/pages 0.14.0 (2026-12-09)

**The Help add-on: the model's descriptions as help** (mde `specs/design/framework/pages-extensions.md`, add-ons).

- **`RuntimeModel`** keeps each entity's and attribute's `description` (the capability design's). They were dropped.
- **A "?" (`Help.jsx`)** beside a Detail's field labels, a List's column headings, a Filter's fields and More's, and
  a panel's title bar (its entity's description). It shows the description as a tooltip and, on a click, as a note
  (Esc or a click elsewhere closes it). Nothing where the model has no description. The "?" doesn't pass its click on,
  so a heading doesn't sort and a title bar doesn't fold.
- **A page turns it off** with `"addons": { "help": false }`.

## @ai-mde/pages 0.13.0 (2026-12-09)

**A Chart panel, bar or pie** (the user: "add chart panel, with a switch pie/bar"). A built-in type, registered like
the others.

- **`{ type: 'Chart', entity, from, by, value?, display? }`:** the panel's records grouped `by` a field, each group
  counted or, with `value` (a number field), totalled. `display` is what it opens as, `'bar'` (the default) or
  `'pie'`. A Bar | Pie switch in the panel changes it, remembered per panel in this browser.
- **How it is drawn** (the charting guidance in the dataviz skill):
  - bars are one hue, each named and valued;
  - pie slices take the categorical hues in a fixed order, by the group's place in its field (its values, or the
    linked records), never its rank, so a filter doesn't repaint them;
  - past 8 groups, the smallest are one grey slice, Other (n);
  - the legend names and values every slice, since four hues are under 3:1 against white;
  - hovering a slice or a legend row brings it forward.
- **The designer** offers its By (a choice, link or text field) and Total of (a number field). Options can now say
  `select: false`: they needn't be among the panel's fields.
- **A Filter narrows it**, as any panel that draws records.
- **Fix:** a date-time (`2026-12-09T20:49:42Z`) showed "Invalid Date"; it shows the date and time.
- **`apps/pages-demo`:** Work board has Work items by type (a pie); Project plan has Allocation by employee (bars).

## @ai-mde/pages 0.12.2 (2026-12-09)

**The designer survives a failing check or panel editor.** A page check that throws is shown as a problem ("the page
check failed: …"), and the panel editor is in its own error boundary. Before, either took the whole page down and it
was drawn again without the designer, losing the design in progress.

## @ai-mde/pages 0.12.1 (2026-12-09)

**A registered panel type declares its options, and the designer offers them.** A new Gantt panel said "a Gantt with
no start field" with no way to choose one in the panel editor.

- **`options`** in a type's registration: `[{ name, title, kind: 'field', accepts?, required?, hint? }]`.
  - **The panel editor** shows them under "As a <type>", each a choice of the entity's properties of a kind it
    accepts (`accepts`: the controls the model gives them, such as `['date']`). A field chosen that isn't one of the
    panel's fields is added to them.
  - **The page check** checks them (`checkOption`): set if required, one of the panel's fields, of an accepted kind.
- **The panel editor:**
  - changing the entity sets From to its records, when the page data has them, and clears the type's options;
  - a registered type that draws records gets "A click chooses".
- **`apps/pages-demo`:** Board declares Lanes by; Gantt declares Starts, Ends and Rows grouped by. Their own checks
  are gone.

## @ai-mde/pages 0.12.0 (2026-12-09)

**Panel types an application adds, and an extended Filter panel: a proof of concept in `apps/pages-demo`** (mde
`specs/design/framework/pages-extensions.md`, its step 1 for panel types and its search item 1).

- **`Extensions`** (`src/extensions.js`, exported from `@ai-mde/pages/react` and `/runtime`): the registry of panel
  types. The built-ins (List, Detail, Measures, Filter) are registered the same way as an application's. Each type
  has `{ type, title, Component, rows?, check? }`.
  - The page (`Page.jsx`), the page check (`check.js`, which runs a type's own `check`) and the designer's panel
    editor read the registry. `PANELS`, `PANEL_TYPES` and `TYPE_LABEL` are gone.
  - Registering a type twice is refused unless it says `replaces`.
- **An error boundary per panel** (`PanelBoundary.jsx`): a failing panel shows its error in its block, with Try again,
  and the page keeps working.
- **The Filter panel:**
  - a quick search, `search: [fields]`, kept as `?q=`;
  - chips, `{ field, chips: true }`, where several ticked values mean any of them;
  - More ▾, `more: true`, which adds a criterion on any field, kept as `?more=field~op~value;…`;
  - what is set shown as chips with ×; Clear empties all of it. `FilterCriteria` parses and formats the More criteria.
- **A Filter narrows every panel of its entity that draws records**, registered types included; before, only List
  and Measures.
- **`RuntimeModel`:** each entity's `transitions` (`from`, `to`, `operation`) and `stateField`.
- **`apps/pages-demo`:**
  - its own panel types, a Kanban (`Board`: dragging a card runs the transition, or edits the lane field in the draft)
    and a Gantt chart (`Gantt`: bars by start and end, grouped, today marked; dragging a bar or its end edits the dates
    in the draft);
  - three pages of its own: Work board, Staffing, Project plan;
  - more sample records in its seed (`npm run reset` and a restart load them).

## @ai-mde/pages 0.11.0, @ai-mde/runtime 0.19.2 (2026-12-09)

**Under the hood moves to the Workbench.** The application's Under the hood page and each page's drawer are removed:
the Workbench's App view shows the same, read from `/health` and `/meta` (mde
`specs/design/workbench/running-app.md`).

- **Removed:** `UnderTheHood.jsx`, `PageHood.jsx`, `RuntimeApp`'s `underTheHood` prop, and the Page's `hood` and
  `pageId` props, with their styles.
- **Kept, for the Workbench's bridge when the application is embedded:** `RuntimeSource.describe` (which `operate`
  sends), `RuntimeSource.calls`, and the orchestrator's `drafted()`.
- **`@ai-mde/pages`:** React and React DOM are optional peers, so a tool that uses only `@ai-mde/pages/runtime` (the
  Workbench) installs no React.
- **The starter's `pages.d.ts`** no longer declares `underTheHood` (runtime 0.19.2).

## @ai-mde/pages 0.10.0, @ai-mde/runtime 0.19.1 (2026-12-09)

**Filters: a panel of their own.** Search stays in the list: its box narrows that list's rows as read. Filters are
criteria that shape the page: they narrow every panel they apply to, and they are kept in the address. Spec: mde
`specs/design/framework/pages-by-convention.md#search-and-filters`.

- **The `Filter` panel:**
  - `filters`: each `{ field, property?, name?, title?, op }`, where `op` is `equals`, `contains`, `from`, `to` or `in`;
  - `applies`: the panels it narrows; by default, its entity's lists and measures.
  - Each control comes from the property: a choice for an enum, a status or a reference (its records by label), a date
    or number input, else text. A Clear button empties them all.
- **The orchestrator:**
  - `filter(name, value)`, `clearFilters(panel)`, `contextNames(page)`, `FILTER_OPS`;
  - filter values are context, kept in the address and given to back and forward;
  - an empty filter is no condition;
  - details and `each` parents are never filtered.
- **By convention:** a profile has a Filter panel above its list, for its list's enum, status and reference columns,
  up to three. `ui.json` `profiles.<Entity>.filters` names its fields, or `[]` for none. The UI schema and the
  runtime's check take it (runtime 0.19.1).
- **Checked (`checkPage`):** filters present, each a property of its entity with a known op; names unique and not a
  choice's; `applies` names panels of the page.
- **The designer:** a Filter panel's filters (field, test) and the panels it narrows, in the panel editor. The type
  list names every type.
- **Under the hood:** the data map draws a Filter panel's arrows to the panels it narrows.
- **Checked:** all 16 demo pages pass the check with their data. Filters narrow, round-trip through the address and
  clear on the demo's data. The panel was rendered server-side. Tests added.

## @ai-mde/pages 0.9.1 (2026-12-09)

**The designer no longer reports optional fields as missing.** Designing the Work items page said "6 problems: the
page shows it as it was until fixed", listing "the page data's WorkItem has no originRef" (and `process`, `element`,
`input`, `output`, `parent`). Those are optional fields no work item had a value for, and the runtime leaves an unset
field out of a record.

- **`checkPage`:** a field the panel's entity defines in the model is judged by the model alone. Only a field the model
  does not define is looked for in the data, in any record (it was the first record only).
- **Checked:** every page of the demo, with its data as read: none has a problem. Plus a test.

## @ai-mde/auth 0.3.0, @ai-mde/runtime 0.19.0, @ai-mde/pages 0.9.0 (2026-12-09)

**The super-user:** `AUTH_SUPER_USER_ROLE=<role>`. Its holders pass every authorization check (every operation,
every record), around whatever Authorizer the application has. Business rules, constraints, transitions and
validation still hold. Spec: mde `specs/design/framework/super-user.md`.

- **`@ai-mde/auth`:** `AuthSettings.superUserRole`. With `AUTH_MODE=none` it needs `NODE_ENV=development` (or test),
  since anyone could name it; with logins it may be used in production.
- **`@ai-mde/runtime`:**
  - `SuperUserAuthorizer` wraps the application's Authorizer;
  - each change it lets through is logged at info, each read at debug;
  - the role is known to user management;
  - `/meta` names it (`superUserRole`);
  - the starter's `.env` offers it, commented out.
- **`@ai-mde/pages`:** `RuntimeApp` shows a super-user every page, panel, action and link, and offers the role under
  "Act as".
- **The demo:** `?role=superUser` (`NODE_ENV=development`, `AUTH_SUPER_USER_ROLE=superUser`).
- **Checked:** on a copy of the demo, `superUser` read what hrAdministrator is refused (any case of the role), and
  opened all 16 pages with no panel hidden. A change was logged; a business rule still refused it. Tests for the
  setting and the Authorizer.

## @ai-mde/runtime 0.18.2 (2026-12-09)

**`mdex-app stop` works when the record of the start is lost.** `stop` and `status` read `app/logs/run.json`; with
it gone (the logs deleted, a crash), `stop` did nothing and `status` said stopped while the application ran.

- **With no record,** they find the process listening on the application's port, and use it only when its command
  line runs this application's entry (its full path). Anything else on the port is left alone, as before.
- **The port's process:** `Get-NetTCPConnection` on Windows, `lsof` elsewhere.

## @ai-mde/pages 0.8.1 (2026-12-09)

**A list a role may not read no longer fails the page.** Before, an HR administrator opening an Employee got "Could not read
the page: hrAdministrator is not allowed to run PerformanceReview.list."; four roles hit this on Employee, and HR
administrators on Client contact too.

- **`RuntimeSource.read`** leaves out a list refused with 403 and keeps the reason in `_refused`. Any other failure still
  fails the read. A refusal now carries its `status`.
- **The orchestrator** treats a panel on a refused list as having nothing to show, so it is hidden, as a panel with no
  choice is.
- **Under the hood** shows the lists refused, with the reason.
- **Checked:** every page opened as every role against `apps/pages-demo`: none fails. Plus a test.

## @ai-mde/pages 0.8.0 (2026-12-09)

**A page's Under the hood:** **</> Under the hood** in each page's header opens a drawer beside the page (`?hood=1`
opens it with the page). It reads the page as it is now, and follows each change.

- **Data map:**
  - the panels and the context between them, drawn as a diagram (a list *chooses* `{customer}`; the detail and the
    orders read `id = {customer}` and `customerId = {customer}`);
  - the mapping of the panel clicked: `from`, `where`, `chooses`, and each field's property, control, editing and
    binding;
  - its entity's relationships, and the page's lookups.
- **APIs:** the page's reads, each operation its panels offer (request, roles, whether you may), and the requests
  made (the last 50: status, ms, body).
- **Data:** the context; each list as read, with its shape (field types) and JSON; each panel's part as drawn.
- **Changes:** the unsaved changes, the requests Save will send in order with their bodies (a new child's parent id
  filled in at save), and the draft as kept.
- **Under it:**
  - `RuntimeSource.describe(op, args)` gives a request without sending it; `operate` uses it, and still refuses a read;
  - `RuntimeSource.calls` keeps the requests made;
  - the orchestrator's `drafted()`, and `usePage`'s `drafted`, `context`, `reads`;
  - tests for each.

## @ai-mde/pages 0.7.0, @ai-mde/runtime 0.18.1 (2026-12-09)

**Under the hood:** one page of the framework's own in every application (`?page=under-the-hood`, at the end of the
menu), for anyone signed in. It reads the running runtime:

- **Server:** its address, the application, the runtime's version, the model, persistence, authentication, and the
  page designer; its health (`GET /health`) with how long it took to answer, and a **Check again** button.
- **APIs:** `GET /meta/api`'s operations, by entity, with their roles and rules, and a search; then the runtime's own
  endpoints.
- **Meta model:** `/meta`'s parts with their runtime schemas, and the entities with their attributes, states,
  operations and relationships.
- **Raw answers:** each can be read as JSON on the page, or opened at its address.
- **Turning it off:** `<RuntimeApp underTheHood={false} />`. The starter's `pages.d.ts` declares the prop (runtime 0.18.1).

## @ai-mde/runtime 0.18.0, @ai-mde/pages 0.6.0 (2026-12-09)

**The page designer in a running application.** A page is designed in the application itself and saved for
everyone in `specs/design/ui.json`. Anyone signed in may design.

- **`ui.json` takes `layouts`**, by page id: `{ layout, panels? }` (the UI runtime schema). The runtime checks at
  start that each one is for a page there is.
- **`UiDefinition.saveLayout(page, entry | null, …)`** sets or removes a page's layout in `ui.json` as written (the
  dashboards merged from capability designs are not written into it). It checks the result against the schema and
  the model, writes it atomically, and serves it at once. It returns the problems; on a problem it writes nothing.
- **`PUT` / `DELETE /meta/ui/layouts/<page>`** (`MetaApi.change`, the routes) for any caller with a session, or
  any caller under `AUTH_MODE=none`. It returns 200 `{ page, layout }` or 400 with the problems. `/meta` says
  `design: true`.
- **`RuntimeApp`** applies the saved layouts to the pages and gives the designer its store (save, and back to the
  original). **Design this page…** appears under View ▾.
- **A demo: `apps/pages-demo`**, hr-runtime's design on the starter, `AUTH_MODE=none`, port 3094.

## @ai-mde/runtime 0.17.0 (2026-12-09)

**The workflow part of `/meta`**, built from the design the `bpmn-integration` branch already had. Workflow is OWF's
(bpmnServer4): OWF runs these definitions; the runtime serves them. **To be verified by the OWF side.**

- **The design schema takes a capability design's `processes`** (Method 0.7.2, the section built on mde's
  `bpmn-process-mode` branch, unchanged): `realizes`, `title`, `version`, `file`, each a BPMN 2.0 file beside the
  design (`processes/<key>.bpmn`). A design with processes no longer fails to load.
- **`meta/WorkflowDefinitions.ts`** reads every process with its BPMN, and checks when the runtime starts that each
  file is there and is a BPMN 2.0 process (its definitions in OMG's namespace, with a process). A missing one, or one
  of another form, stops the start.
- **`GET /meta/workflow`:** `{ engine, processes: [{ capability, key, title, version, realizes, file, bpmn }] }`.
  `/meta/workflow/schema` is the capability design schema (its `processes`).
- **The runtime does not deploy or run them.** The branch's process mode, which did, stays parked.
- Tests: `test/workflow-definitions.test.js`; `test/runtime-schemas.test.js` updated.

## @ai-mde/runtime 0.16.0 (2026-12-09)

**The application's API as OpenAPI 3.1**, served at `GET /meta/api`. This is the roadmap's "OpenAPI from the design"
and the Method's `openapi-contract` Feature, for an application on the runtime.

- **Generated from the model on each request** (`meta/OpenApiDocument.ts`), never written, so it cannot drift from
  what runs. It covers every route the runtime serves for the model: list (attributes as filters), get, create,
  update, delete, and each transition or custom operation (`POST /api/<Entity>/<operation> { id, … }`).
- **Each operation** carries:
  - its id, `<Entity>.<operation>`, and its title;
  - the rules it can refuse with (`x-mde-rules`, and a `422`);
  - the roles the access control gives it (`x-mde-roles`);
  - the runtime's refusal body for every 4xx.
- **A record and its input:**
  - a record shows what the runtime sets (the key, a Feature's fields) as read-only;
  - an input leaves those out, and requires only what the runtime cannot fill (no default, not the state).
- **The sessions:** the `mde_session` cookie, or the bearer token.
- **`/meta`'s fifth part, `api`:** its schema is OpenAPI 3.1's own, named (`/meta/api/schema` refers to it) and not
  shipped.
- Tests: `test/openapi.test.js`; `test/runtime-schemas.test.js` updated.

## @ai-mde/runtime 0.15.0 (2026-12-09)

`/meta` is complete for the four parts that exist, **reusing what the Method and the runtime already defined**
(mde `specs/design/framework/runtime-schemas.md`).

- **`meta/RuntimeSchemas.ts`** lists each part and its runtime schema:
  - `data-model` and `use-cases` use the Method's **capability design schema**, which the runtime already
    validated every design against;
  - `access-control` uses **`access-control.schema.json`** (new), the schema of the Method's existing authorization
    format, unchanged. Both existing `authorization.json` files are valid against it;
  - `ui` uses `ui.schema.json`.
- **`/meta`:**
  - `GET /meta` lists all four;
  - `GET /meta/<part>` serves the part, and `/meta/<part>/schema` its schema;
  - `data-model` and `use-cases` are the capability designs, each valid against the schema;
  - `access-control` is `authorization.json`.
- **`authorization.json` is checked against its schema when the runtime starts**, as `ui.json` is.
- **The UI schema's `measure` and `conditions` are the capability design schema's**, copied unchanged: a measure
  means the same in both. Attribute names in its profiles follow the design's naming.
- **What stays:** `GET /model`, `/use-cases` and `/capabilities`, the compiled view the runtime contract (C1 to C3)
  and its callers rely on.
- Tests: `test/runtime-schemas.test.js`, `test/ui-definition.test.js` updated. The contract's scenarios M1 to M5 are in
  the mde tools' `test/runtime-contract/SCENARIOS.md`.

## @ai-mde/runtime 0.14.1 (2026-12-09)

- **The starter's `.gitignore` lists `.env`.** `.env` holds this machine's settings and, with logins, the session
  secret (`AUTH_SECRET`), so it must never be committed. Before this release an application made by the starter
  alone (not through `mde init`, which already adds it) could commit it.

## @ai-mde/runtime 0.14.0, @ai-mde/pages 0.5.0 (2026-12-09)

**Runtime schemas and `/meta`:** an application on the runtime is fully discoverable (mde
`specs/design/framework/runtime-schemas.md`).

- **The runtime schemas** are formal artifacts, one per concern, shipped in `schemas/` (the former `contract/`) and
  exported as `@ai-mde/runtime/schemas/*`. The first is **`ui.schema.json`**, the UI. The data model, use cases,
  workflow and access control follow.
- **The application's UI definition** is `specs/design/ui.json` (`meta/UiDefinition.ts`):
  - its style, its navigation per role, its profile overrides, and every page that is not a profile (`dashboard`
    with its measures; `page`, one of the application's own, with what it serves);
  - **checked when the runtime starts**, against the schema and against the data model and the access control
    (unknown entity, attribute, children, role or page). An invalid one stops the start with every problem listed;
  - a capability design's dashboards (pages before 0.14.0) are merged in, `ui.json` winning on an id.
- **`/meta`** (`http/MetaApi.ts`) replaces `GET /ui`:
  - `GET /meta` is the index;
  - `/meta/ui` is the definition, `/meta/ui/schema` the runtime schema, and `/meta/ui/catalog` the page catalog.
- **`PageCatalog.build(entities, ui)`** takes the UI definition: its pages of kind `page` and `dashboard`.
- **`@ai-mde/pages`'s `RuntimeApp`** reads `/meta/ui` and `/meta/ui/catalog`, and its dashboards come from the
  definition's pages.
- The guide describes `ui.json` as the runtime schema's definition; pages are no longer in `design.json`.
- Tests: `test/ui-definition.test.js`; `test/page-catalog.test.js` updated.

## @ai-mde/runtime 0.13.3, @ai-mde/pages 0.4.0 (2026-12-09)

**The page catalog**, the yellow pages (mde `specs/design/framework/pages-by-convention.md`, "The page catalog").

- **`PageCatalog`** (`meta/PageCatalog.ts`, also exported alone as `@ai-mde/runtime/catalog`): every page and what
  it performs, `{ entity, function }`, for whom. It covers a profile per main entity (its functions and its parts'),
  a dashboard per designed one, and the pages `ui.json` declares.
- **A link** names an entity and a function, never a page: `resolve({ entity, function, record? }, roles)` gives the
  page and its address. A declared page comes first, then a profile, then a dashboard.
- **`@ai-mde/pages`:**
  - A reference shown on a page is a link to its record's page, when the catalog has one for the person
    (`Navigation`, `useNavigation()`).
  - `RuntimeApp` resolves links through the catalog, and back and forward move between pages.

## @ai-mde/pages 0.3.0, @ai-mde/runtime 0.13.2 (2026-12-09)

The rest of the pages by convention (mde `specs/design/framework/pages-by-convention.md`).

- **Dashboards with no page written** (`pages/src/runtime/DashboardPages.js`):
  - Each designed page of kind `dashboard` with its `measures` becomes a page with a `Measures` panel per entity,
    for the page's roles.
  - Measures (`pages/src/measures.js`) are a count, sum, average, least or most, over the records that meet the
    measure's condition (the runtime's conditions), in all or by a field. A group by a reference is named by its
    record's label.
  - The page checker knows the `Measures` panel and checks each measure's aggregate and fields.
- **The application's UI choices, `specs/design/ui.json`**, served by the runtime with the design's pages at
  `GET /ui`:
  - `style`: an accent and a density;
  - `navigation`: per role, a landing page and a menu;
  - `profiles`: overrides of a profile (`omit`, `columns`, `hidden`, `children`, `tabs`).
- **`RuntimeApp`:**
  - It draws the designed dashboards and the profiles with their overrides.
  - Its menu is the role's `navigation` (its landing first), else the role's dashboards then the profiles it may read.
  - It applies the style.
- **The guide** has a section on `ui.json` and designed dashboards.
- Tests: `pages/test/runtime.test.mjs` (dashboards, measures, the orchestrator's groups, overrides).

## @ai-mde/runtime 0.13.1 (2026-12-09)

- **The guide** `docs/building-an-application.md` (new; linked first in the README) is the one page an AI or a
  developer reads to build an application, instead of the runtime's source. It covers:
  - what to write, and what the framework already does;
  - the design's formats, with an example entity the runtime loads as written;
  - the rule kinds and conditions;
  - Entity Classes, a code rule and a custom operation;
  - the seed, the pages, the tests (who is calling, what to prove), and the commands.
- **The starter adds `npm run reset`**, which puts the records back to the seed.

## @ai-mde/runtime 0.13.0 (2026-12-09)

ABE retired (Method 0.7.0): the capability groups entities, composition says which are parts.

- **The requirements reader** (`meta/requirements/capability.ts`):
  - `entityFolders(requirementsDir)` lists every folder that holds entity specs: each capability's own, and its entities' folders at any depth (a part with parts in a folder inside; `events/` excluded). An ABE folder is an entity's folder.
  - The application's entities are read from all of them (`application.ts`), including entities directly under a capability.
- **A capability's `mainEntities`** (`MainEntityInfo`): each main entity, directly under it or the entity its folder is named after, with its parts and its logical data model page (`erd-<folder>.md`, else the capability's).
  - The overview's `## Entities` (and `## ABEs` before 0.7.0) adds the entities it links from elsewhere.
  - `abes` and `abeFolders` remain, deprecated, in their old shape, for one release.

## @ai-mde/pages 0.2.0, @ai-mde/runtime 0.12.1 (2026-12-09)

- **The framework's pages are a package of this repository**: `packages/pages`, `@ai-mde/pages`, moved from
  `c:\mde\page-framework` (0.1.0, retired; its history stays there). They are a workspace, in `npm test` and
  `publish:pages`. React is the application's (a peer).
- **The starter depends on `@ai-mde/pages`** like `@ai-mde/auth` and `@ai-mde/help`: by path from the repository, by
  version once published. The application's `main.tsx` is `RuntimeApp`, always; the starter no longer looks for a
  `page-framework` folder or writes a second shell. Vite dedupes React, and serves the package's folder when it is
  linked from the repository.
- **The pages are tested against the runtime** (`packages/pages/test/runtime-contract.test.mjs`): a design the
  runtime loads, as `GET /model` sends it, drawn as profile pages that check.

## @ai-mde/runtime 0.12.0 (2026-12-09)

The pages come from the page framework (mde `specs/architecture/framework-first.md`, step 7).

- **The starter draws the application with the page framework** when `page-framework` is beside the
  framework's repository (the first folder of that name above the runtime). In that case:
  - the application's `main.tsx` renders `RuntimeApp`: a profile page for each root entity, from
    `GET /model`, with no page written;
  - `page-framework` is a dependency by path, with its types declared;
  - the Vite configuration lets Vite serve its folder and dedupes React.

  Without it, the plain shell is as before.
- **The authorization file matches an operation's split transitions by the operation that makes them**
  (`transitions.ts`), not by a name prefix, like the update check in 0.9.1.

## @ai-mde/runtime 0.11.0 (2026-12-09)

Composition (mde `specs/architecture/framework-first.md`, step 6; Method 0.6.1).

- **A design relationship's `kind` reaches the model.** It is on the child's reference attribute, and
  on the parent's derived relationship to its children (`relationships.ts`), which the profile pages
  will read.
- **Deleting a parent deletes its composition children first**, in the same transaction, each by its
  own entity's `delete` (`EntityClass.deleteComposed`).
  - Its hooks and audit run, and the caller must be allowed to delete it.
  - A refused one undoes the whole delete.
  - A composition child whose entity has no `delete` stops the parent's delete, saying so.
  - Any other reference still stops it, as before.
- The shipped design schema (`contract/`) is Method 0.6.1's.
- Test: `test/composition.test.js`.

## @ai-mde/runtime 0.10.0 (2026-12-09)

The framework gives what every application wrote for itself (mde `specs/architecture/framework-first.md`,
steps 3 to 5).

- **The App Runner** (`src/runner/AppRunner.ts`, the `mdex-app` command, `@ai-mde/runtime/runner`):
  `start`, `status`, `stop`, `restart`, `build`, `verify`, the same for every application.
  - It runs the application's entry (`app/backend/app.ts`) in the background, waits until `/health`
    names this project, and records the process in `app/logs/run.json`.
  - It stops only that process, and only while its command line is still that start's.
  - `build` builds the pages with Vite; `verify` runs `app/tests/` against the running application.
  - It replaces each application's own start script, such as hr-prototypex's `scripts/runtime.mjs`.
- **The starter** (`src/starter/Starter.ts`, `@ai-mde/runtime/starter`): the files an application
  begins with. `mde init --stack mde-runtime` writes them.
  - `package.json`, with the App Runner's commands and the framework packages by path or version.
  - The application's class, extending `Application`, with no Entity Class yet.
  - The pages' shell and their one data-access module.
  - A first test.
  - `tsconfig.json`, and the `.gitignore` and `.env` lines.
- **What `mde probe` needs** (`src/http/ProbeRoutes.ts`):
  - `GET /api/__mde/operations` gives every operation of the model and its route.
  - `POST /api/__mde/session { role }` gives a session for a user holding the role, through the
    login bypass: development only (`AUTH_BYPASS`), with local logins. With no logins it answers 409,
    since a caller names its role.
  - So an application on the runtime is probed with nothing of its own.
- Tests: `test/probe-routes.test.js`; the starter in the mde tools' `app-scaffold.test.js`.

## @ai-mde/runtime 0.9.1 (2026-12-09)

The three defects the hr-runtime trial found (mde `specs/architecture/framework-first.md`, step 2).

- **An operation that reaches more than two states keeps every transition.**
  - Before, an operation such as `update` lost transitions from its third target on, and a target
    reached from several states, listed apart, was mishandled.
  - Now the transitions are grouped by operation first (`src/meta/transitions.ts`, shared by the
    design loader and the Markdown requirement reader). One target is named by the operation; several
    targets give one transition per target (`updateConfirmed`). The target's first letter is always a
    capital, so a lower-case state works too.
  - Each transition records its `operation`. The update check (`EntityClass.assertStateChange`) and
    the loader match on it, not on a name prefix, so `updateStatus` is no longer taken for one of
    `update`'s transitions.
- **The design schema is found wherever the Method keeps it, and the runtime ships its own.**
  - Since Method 0.6.0 the schema is in `metamodel/design/model/`; the runtime looked one level up.
    It now looks in both.
  - When neither the application nor the caller gives a Method copy (an application started by its
    own `npm start`), the runtime uses the schema and Feature catalog it ships in `contract/`,
    exported as `@ai-mde/runtime/contract/*`. The mde tools test that these copies are the Method's.
- **A designed attribute of a Feature's name and type is the Feature's.**
  - A `version` the requirements list, beside optimistic-concurrency, no longer stops the model from
    loading. It becomes the Feature's attribute, keeping the design's label, column and description.
  - Of another type it is still refused, now saying what to do.
- Tests: `test/transitions.test.js`, `test/contract-and-features.test.js`.
