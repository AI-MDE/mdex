# mdex changelog

Changes to the packages in this repository, newest first. Each package's version is in its
`package.json`. Earlier changes are in the Git history and the runtime overview's status
(`docs/runtime-application-architecture.md` §25).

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
