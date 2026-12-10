# skeleton

The framework's smoke test: a tiny application on the MDE runtime with what every application relies on, in
miniature (mde `specs/design/tools/prepare.md`). `mde prepare` copies it into a scratch folder, links the project's
installed packages, and runs it before preparing a project: when it passes, the framework and its install work.

- **The design** (`specs/design/`): one capability, `notebooks`.
  - `Member`: people who sign in (`user-account`).
  - `Notebook`: owned by a member; Draft → Published (a transition); a constraint (`titled`).
  - `NotebookPage`: part of a notebook (a composition: deleted with it); a code rule (`unique-heading`).
  - Three roles: `writer`, `reader`, `admin` (who manages users).
- **Code:** one Entity Class, `app/backend/NotebookPage.ts`, for the code rule.
- **Seed:** a member who writes, a notebook and its page, an administrator and a reader who are no record (`$users`).
- **Tests** (`app/tests/skeleton.test.ts`):
  - health, with the design loaded;
  - create and publish;
  - the constraint and the code rule refusing, each naming its rule;
  - the composition's delete;
  - a role refused (403);
  - with logins: a password, a wrong one, no session (401), a disabled user.

Run it on its own: `npm install`, then write `.env` (`MDE_RUNTIME_PORT`; for logins `AUTH_MODE=local`,
`AUTH_SECRET`, `AUTH_BYPASS=1`, `AUTH_DEV_PASSWORD`, `AUTH_ADMIN_ROLE=admin`, `NODE_ENV=development`), then
`npm run verify`.
