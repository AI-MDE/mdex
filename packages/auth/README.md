# @omnibuilder/auth

Authentication and users for MDE applications, framework-neutral: users linked to the business records that are people (an Employee, a Client Contact), login by email and password, signed sessions, and the principal everything after authentication sees. The MDE runtime uses it through the `node:http` adapter; a NestJS backend uses the same package. The design is [docs/authentication.md](../../docs/authentication.md).

## Use

```js
import { Auth, AuthSettings, UserAccountMapping } from "@omnibuilder/auth";
import { NodeAuthRoutes } from "@omnibuilder/auth/node";

const auth = new Auth({ settings: AuthSettings.fromEnvironment(process.env, { usersMapped: true }), users: myUserStore });
const routes = new NodeAuthRoutes(auth);

http.createServer(async (req, res) => {
  if (await routes.handle(req, res)) return;          // /auth/login, /auth/logout, /auth/me, …
  const principal = await routes.authenticate(req);   // { id, name, email, roles, records } or null
  // … authorize principal.roles, record principal.id
});

// When a record that is a person is created or changed, in its transaction:
const employees = new UserAccountMapping({ entity: "Employee", config: { email: "email", name: "fullName", roles: ["employee"] } });
await auth.provisioner.recordSaved(employees, employeeRecord);
```

| Part | What |
|---|---|
| `Auth` | the composition root: makes and wires the parts below from the settings and a `UserStore` |
| `AuthSettings` | `AUTH_MODE` (`none`, `local`), `AUTH_SECRET`, `AUTH_SESSION_HOURS`, `AUTH_BYPASS`, `AUTH_DEV_PASSWORD`, `AUTH_ADMIN_ROLE`, `AUTH_COOKIE_SECURE` |
| `User`, `UserStore`, `MemoryUserStore` | the profile (own roles, links to records, status, password hash) and where it is kept |
| `UserAccountMapping`, `UserProvisioner` | an entity's `user-account` Feature, and keeping users in step with its records |
| `PasswordHasher`, `SessionCodec`, `SessionCookie` | scrypt hashes; HMAC-signed, expiring tokens; the HttpOnly cookie |
| `Authenticator`, `SessionAuthenticator`, `NamedRoleAuthenticator` | who is calling: the session (`local`), or the role the caller names (`none`) |
| `LoginService`, `AuthEndpoints`, `UserSeed` | login, the bypass, passwords; the `/auth` routes; the seed's `$users` |
| `@omnibuilder/auth/node` `NodeAuthRoutes` | the `node:http` adapter |
| `@omnibuilder/auth/pg` `PgUserStore` | the users in PostgreSQL (`mde_users`; `PgUserStore.migration()` gives the table), over any `pg`-like `query`, so the store adds no driver |
| `@omnibuilder/auth/nest` `AuthModule`, `AuthGuard`, `CurrentPrincipal`, `AUTH` | the NestJS adapter (`@nestjs/common` and `@nestjs/core` are optional peer dependencies) |

## In NestJS

```ts
import { Auth, AuthSettings } from "@omnibuilder/auth";
import { AuthModule, CurrentPrincipal, AUTH } from "@omnibuilder/auth/nest";
import { PgUserStore } from "@omnibuilder/auth/pg";

const auth = new Auth({ settings: AuthSettings.fromEnvironment(process.env, { usersMapped: true }), users: new PgUserStore({ queryable: () => currentClientOrPool }) });

@Module({ imports: [AuthModule.forRoot({ auth, publicPaths: ["/health"] })], controllers: [EmployeesController] })
export class AppModule {}

@Controller("employees")
export class EmployeesController {
  constructor(@Inject(AUTH) private readonly auth: Auth, private readonly employees: EmployeeService) {}
  @Get() list(@CurrentPrincipal() principal: Principal) { return this.employees.list(principal); }
}
// EmployeeService.create/update/delete: in the same transaction, auth.provisioner.recordSaved(mapping, employee).
```

`forRoot` serves the `/auth` routes (the same as the runtime's) and registers `AuthGuard` app-wide: a route with no login is refused with 401 unless it is one of `publicPaths`. The application's own `UserStore` keeps the users in its database; its access enforcer checks the principal's roles.

## Develop

```sh
npm install
npm test        # node --test test/*.test.js
npm run build
```
