# @ai-mde/pages changelog

Newest first. The version is in `package.json`; earlier changes are in the Git history.

## 0.2.0 (2026-12-09)

Moved into mdex as `@ai-mde/pages`, a package beside the runtime (mde `specs/architecture/framework-first.md`): the
framework's pages are versioned, tested and released with the runtime whose model they read.

- **The package is `@ai-mde/pages`.** Its exports are as before: `./runtime`, `./react`, `./page.css`.
- **The runtime's starter depends on it** like the other framework packages: by path from the repository, by version
  once published. It no longer looks for a `page-framework` folder.
- **A test against the runtime itself** (`test/runtime-contract.test.mjs`): a design the runtime loads, sent as
  `GET /model` sends it, drawn as profile pages that check. A change to the runtime's model that the pages cannot
  read fails in the same CI run.
- The HR demo sample stays for development; it is not published (`files`).
- `c:\mde\page-framework` keeps the history up to 0.1.0 and is retired.

## 0.1.0 (2026-12-09)

The framework on the MDE runtime (mde `specs/architecture/framework-first.md`, step 7; `specs/design/framework/pages-by-convention.md`).

- **`src/runtime/`** (`@ai-mde/pages/runtime`):
  - **`RuntimeModel.from(GET /model)`**: the runtime's model as this framework's.
    - Each property's control comes from its type: dates, numbers, flags, an enum's values, a reference as a link.
    - The key and the fields the runtime sets (a Feature's, generated ones) are read-only.
    - Each operation keeps the roles the application's authorization gives it: `*` when the authorization does not name the entity. The runtime's reads are named as reads.
    - The records that refer to an entity are kept, with their Kind.
  - **`ProfilePages`**: pages by convention. A profile page for each root entity (one that is not a composition child):
    - its list (it chooses the record);
    - the chosen record's details (edited where the person may, its transitions as actions);
    - the records that refer to it below, as tabs when there are several. A composition child is edited in place, added with its parent filled in, and removed; an association's records are listed.

    Every page passes `checkPage`.
  - **`RuntimeSource`**: the runtime's REST API as the pages' source.
    - Each list the page names is read as `GET /api/<Entity>`.
    - The changes are `POST`, `PATCH` and `DELETE`, and any other operation is `POST /api/<Entity>/<operation>`.
    - A refusal's message, with the rule, is the page's message.
- **`RuntimeApp`** (`@ai-mde/pages/react`): a whole application on the runtime, with a menu of the profiles the person may read.
  - The roles come from `/auth/me`, or with no logins `?role=`, with a chooser of the model's roles.
  - An application's own pages, by id, replace a profile.
- **Lookups can keep a value and show a label** (`{ from, value, label }`): a reference is chosen and shown by its record's name, and kept as its id. A lookup without `label` is as before.
- **A property the model gives values** (an enum) is a choice of them.
- **`Page` takes `roles`**: the signed-in person's.
- **React is a peer dependency**, so an application's own React is the only one.
- **The package exports** `./runtime`, `./react` and `./page.css`.
- Test: `test/runtime.test.mjs`.
