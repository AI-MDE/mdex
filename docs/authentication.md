# Authentication and users

Status: steps 1 (`packages/auth`), 2 (the runtime) and 5 (the NestJS adapter, `@omnibuilder/auth/nest`) built, with `PgUserStore` (`@omnibuilder/auth/pg`) for a backend's own database; step 3 (the Method, 0.3.140–0.3.141) written; the Workbench sends the runtime's bypass token (tools 0.3.213), 2026-10-18. Step 4 (HR-Prototypex) is the application agent's. The super-user role (`AUTH_SUPER_USER_ROLE`) is built since `@omnibuilder/auth` 0.3.0 and `@omnibuilder/runtime` 0.19.0 (2026-12-09). It realizes the `Authenticator` of [runtime-application-architecture.md §11](runtime-application-architecture.md#11-authentication-users-and-authorization) and the users of [case-work.md §4](case-work.md#4-users), designed once for both, and it can be used by a NestJS backend as well as by the MDE runtime.

## 1. What it is

- **Who is calling** is a user who logged in, not a role a request names. Every request ends up with one principal, `{ id, name, roles, records }`, and everything after authentication sees only that: authorization, history, `createdBy`, comments, "my work".
- **A user is a profile kept beside the business records.** An application says which entities are people (an Employee, a Client Contact). Each of their records is linked to a user, so every employee and every client contact can log in, with that user's roles. One person who is both (the same email) is one user, linked to both records.
- **Authentication is its own package**, `@omnibuilder/auth` (`packages/auth`). It does not depend on the runtime, on NestJS, or on an HTTP framework. The runtime uses it, and so does a NestJS backend (the `nest-carbon` stack), through a small adapter each.

Authentication answers "who are you"; what you may do is still the generated Authorization, checked by the engine (or by a NestJS app's access enforcer). 401 means not logged in; 403 means not allowed.

## 2. The user mapping: the `user-account` Feature

An entity whose records are people applies the Method's optional Feature `user-account` in its design, as it applies `optimistic-concurrency`:

```json
"Employee": {
  "features": {
    "user-account": { "email": "email", "name": "fullName", "roles": ["employee"] }
  }
}
"ClientContact": {
  "features": {
    "user-account": { "email": "email", "name": "name", "roles": ["clientApprover"] }
  }
}
```

- `email`: the attribute holding the login (required, unique among the users, not among the records).
- `name`: the attribute the user's name is taken from (default: the entity's label).
- `roles`: the Authorization roles (`authorization.json` `roles`) every user linked to this entity holds. Roles a particular person holds beyond these (an employee who is also an HR Administrator) are kept on the user, given by an administrator.
- `active` (optional): a condition on the record. When it no longer holds (an employee who has left, a deleted contact), the link is inactive and its roles no longer count. A user with no active link and no roles of its own cannot log in.

What it does, on the entity's lifecycle (a runtime Feature, `UserAccountFeature`, like `AuditFeature`):

| When | Then |
|---|---|
| a record is created | the user with that email is found, or created; the record is linked to it |
| its email or name changes | the link moves to the user with the new email (created if needed); the name is updated |
| it is deleted or no longer `active` | the link is marked inactive (the user is kept, for history) |

Provisioning runs in the record's transaction: a refusal (an email that is not one, a missing email when `required`) undoes the record's change too. A record linked to a disabled user is still linked; the user stays disabled.

## 3. The package

`packages/auth`, one class per file, no runtime or framework imports:

| Class | Responsibility |
|---|---|
| `User` | the profile: `id`, `email`, `name`, `roles` (its own), `links` (`{ entity, id, roles, active }`), `status` (`active`, `disabled`), `passwordHash` |
| `UserStore` (interface) | find by id or email, save, find a record's user. The runtime implements it over its own store; a NestJS app over its database |
| `MemoryUserStore` | a `UserStore` for tests |
| `UserAccountMapping` | one entity's `user-account` configuration: how a record becomes the user's email, name, link and roles |
| `UserProvisioner` | applies a mapping to a record created, changed or removed: finds or creates the user, moves its link |
| `PasswordHasher` | hashes and verifies a password (`scrypt`, from `node:crypto`; no dependency) |
| `SessionCodec` | issues and reads a session token: the user id and an expiry, signed (HMAC-SHA256) with `AUTH_SECRET` |
| `Principal` | who is calling: built from a user, its own roles plus its active links' roles, and the records it is (`records: [{ entity: "Employee", id: "e1" }]`, `recordOf("Employee")`) |
| `NamedRoleAuthenticator` | the `Authenticator` of `AUTH_MODE=none`: the `x-actor` and `x-role` the caller names |
| `UserSeed` | the seed's `$users`, created once by email |
| `AuthEndpoints` | the `/auth` routes, framework-neutral: method, path, principal and body in; status, body and cookie out. Both adapters answer through it |
| `Auth` | the composition root: makes and wires the parts from the settings and a `UserStore` |
| `Authenticator` (interface) | `authenticate(request) → Principal \| null`, from a neutral `AuthRequest` (`headers`, `cookies`) |
| `SessionAuthenticator` | the default: reads the session cookie or `Authorization: Bearer` token, loads the user (so a disabled user is refused at once), gives its principal |
| `LoginService` | `login(email, password)`, `loginAs(userId)` (the development bypass), `logout`, `changePassword`; each returns the session to set |
| `AuthSettings` | the configuration, from the environment (below) |

Adapters, each a thin layer and its own subpath export:

- `@omnibuilder/auth/node`: `NodeAuthRoutes`, for a plain `node:http` server (the runtime): `GET /auth/settings`, `POST /auth/login`, `POST /auth/login-as` (the bypass), `POST /auth/logout`, `GET /auth/me`, `POST /auth/password`, `GET /auth/users` (the administrator's list; the development picker when the bypass is on), `GET`/`PATCH /auth/users/<id>`, `POST /auth/users/<id>/password`; and `authenticate(req)` for every other request.
- `@omnibuilder/auth/nest`: `AuthModule.forRoot({ auth, publicPaths })` (a global module: it serves the routes above as middleware, through `NodeAuthRoutes`, so they are the runtime's; registers `AuthGuard` as `APP_GUARD`; provides the `Auth` under the `AUTH` token), `AuthGuard` (a `CanActivate` that authenticates and puts the principal on the request; 401 when there is none, outside `/auth` and `publicPaths`), and `@CurrentPrincipal()` (a parameter decorator). No decorators in the package itself (its code runs with its types stripped). `@nestjs/common` and `@nestjs/core` are optional peer dependencies, so the runtime never installs NestJS.

An application replaces the `Authenticator` (an identity provider through OIDC, later an `OidcAuthenticator` here) without changing anything after it.

## 4. Configuration

| Setting | Meaning |
|---|---|
| `AUTH_MODE` | `none`: no login; the caller names a role (`x-role`), as today, for an early prototype. `local`: users log in with email and password. Default: `local` when an entity applies `user-account`, else `none` |
| `AUTH_SECRET` | the key sessions are signed with. Required in `local`; the runtime refuses to start without it |
| `AUTH_SESSION_HOURS` | how long a session lasts (default 12) |
| `AUTH_BYPASS` | `1` in development: the login page lists the users and logs in as one without a password. It skips only the password check: it issues the same signed session the login issues, so development goes through the same path as production. Refused unless `NODE_ENV=development` (or `test`), as `AUTH_DEV_PASSWORD` is |
| `AUTH_DEV_PASSWORD` | in development, the password of every user who has none yet, so a seeded user can log in with a password too |
| `AUTH_ADMIN_ROLE` | the role that manages users (their roles, status and passwords) and may link a record to an existing user |
| `AUTH_SUPER_USER_ROLE` | a role whose holders pass every authorization check (business rules, constraints, transitions and validation still apply). Off unless set. With `AUTH_MODE=none` it is refused outside development, since anyone could name the role (mde `specs/design/framework/super-user.md`) |

The session is an `HttpOnly`, `SameSite=Lax` cookie (`mde_session`), `Secure` when served over HTTPS; a client that cannot use cookies asks for the token (`token: true` in the login's body) and sends it as a bearer token. A page never gets the token. A body is read only when it is sent as JSON (`415` otherwise), so another site's form cannot post a login or a change. Five wrong passwords in a row for one email lock its logins for fifteen minutes (`429`), in the process. A password is never logged, returned or stored except as its hash.

**Linking a record to an existing user** (an email that is already some user's login) gives that user the record's roles, so the provisioner refuses it (`403`) unless the host says the one making the change may: the runtime allows the system and the user administrator (`AUTH_ADMIN_ROLE`); a NestJS backend passes `mayLinkExisting` to `recordSaved`. A record with a new email gets a new user, which has no password until it is given one.

## 5. In the runtime

- **The users are kept in the application's store**, as the store's own documents (collection `users`), beside the records and in the same transactions: under `documents` in `data.json` on JSON, in `mde_documents` on PostgreSQL, created by the runtime the first time it needs it, like its history. The `RuntimeUserStore` implements `UserStore` over them. They are not an entity, so not in `/api/…`; they are managed through `/auth/…`.
- **At start**, the seed's `$users` are created (once, by email) and every record of an entity applying `user-account` is provisioned (`UserAccountReconciler`): records the application's own migrations and seed wrote (PostgreSQL), or written before the Feature was applied, get their users. A record the mapping refuses is reported, not fatal.
- **The seed** creates users through the mapping: seeding the employees and contacts creates their users. A seed may also give users of its own (`$users`: an administrator who is no record), with their roles.
- **`Caller` goes.** The HTTP layer authenticates each request and hands the engine the principal; the engine authorizes the principal's roles (any one of them granting is enough) and `ctx.principal` is that user. History and `createdBy` record the user's id; a label shows its name.
- **The Workbench's bypass** (`x-mde-bypass-authorization`) is honoured, in any mode, only with the token the runtime writes to `app/logs/.runtime-token` at start, which the Workbench reads and sends (tools 0.3.213); any other value is ignored.
- **`AUTH_MODE=none`** keeps today's behaviour, for a prototype before users: `x-role` and `x-actor`, trusted as sent. Because they are trusted as sent, the runtime then listens on loopback only (`HOST` 127.0.0.1, ::1 or localhost) and refuses to start on another address, unless `AUTH_NONE_ALLOW_NETWORK=1` says the listener is reachable only by its developer (a container's own network); it then warns at start. The constant bypass header `x-mde-bypass-authorization: 1` is no longer honoured in any mode: only the Workbench's token, written beside the log at each start, bypasses authorization.
- Administration: `GET/PATCH /auth/users/<id>` (roles, status) and `POST /auth/users/<id>/password` (reset), for a role the application names in its configuration (`AUTH_ADMIN_ROLE`, e.g. `hrAdministrator`).

## 6. In a NestJS application

The `nest-carbon` stack's server Target uses `@omnibuilder/auth/nest`: the app's root module imports `AuthModule.forRoot({ auth, publicPaths })`, the `Auth` made with a `UserStore` over its own users table (in its migrations); the guard is then app-wide, and its access enforcer reads the principal the guard put on the request (`@CurrentPrincipal()`). It calls `UserProvisioner` from the services that create, change and delete the entities applying `user-account`, in the same transaction. The front end's login page, the session, the bypass and the settings are the same as on the runtime.

## 7. In the Method

- A new optional Feature, `security/user-account`: an entity's records are people who log in; its configuration as in §2; its checks: each record has a linked user, a changed email moves the link, a deleted record's link is inactive, the roles named exist in the Authorization.
- A Feature `authentication` (from the earlier `dev` Method's, brought up to date): the two modes, the guarded bypass, the session, 401 against 403, no plaintext passwords; realized by `@omnibuilder/auth`.
- `user-identity`: the principal it describes is the one `@omnibuilder/auth` builds.
- Stacks: `mde-runtime` realizes both; `nest-carbon` names `@omnibuilder/auth/nest` for them.
- The UI: a login page (email and password; the user picker when the bypass is on), the signed-in user in the header (`user-profile-header`), logout; the role picker of a prototype only in `AUTH_MODE=none`.

## 8. Steps

1. `packages/auth`: the classes of §3 and their tests, with `MemoryUserStore`.
2. The runtime: `RuntimeUserStore`, `UserAccountFeature`, the HTTP adapter, the principal into the engine (roles, any-of), the Workbench token, the seed. `AUTH_MODE=none` unchanged.
3. The Method: the two Features, the stacks, the UI Features; version and changelog.
4. HR-Prototypex (by the application agent, from the Method): `user-account` on Employee and ClientContact, the login page, the header.
5. The NestJS adapter, proven on a `nest-carbon` application.

## 9. Open questions

1. A record whose email is blank: no user (it cannot log in), or refused? Proposed: no user; `user-account` can say `required: true`.
2. Roles from the record's data (an Employee's `jobTitle` making them a manager): later, as a mapping `rolesFrom: { attribute, values }`; for now an administrator gives them.
3. A user's first password in production: an invitation (a one-time link) needs email delivery, which the runtime does not have. Proposed for now: an administrator sets it; invitations come with notifications.
