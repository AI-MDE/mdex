// The authentication routes, whatever framework serves them: each takes the method, the path, who
// is calling and the request body, and gives an EndpointResult (status, body, the cookie to set).
// The node:http adapter and the NestJS one both answer through this, so the routes are the same.
//
//   GET   /auth/settings              the mode and whether the bypass is on (for the login page)
//   POST  /auth/login                 { email, password, token? } → the session: its cookie, and the bearer `token` when asked (`token: true`)
//   POST  /auth/login-as              { userId }: the development bypass
//   POST  /auth/logout                { everywhere? }: ends this session (or all of the user's)
//   GET   /auth/me                    the principal, or 401
//   POST  /auth/password              { current, password }: change one's own
//   GET   /auth/users                 the users: everyone's profile for the administrator; with the bypass on, the picker's list
//   GET   /auth/users/<id>            one user (administrator)
//   PATCH /auth/users/<id>            { roles?, status? } (administrator)
//   POST  /auth/users/<id>/password   { password }: reset (administrator)
import type { EndpointResult } from "./types.ts";
import { Principal } from "./Principal.ts";
import type { UserStore } from "./UserStore.ts";
import type { LoginService, LoggedIn } from "./LoginService.ts";
import type { SessionCookie } from "./SessionCookie.ts";
import type { AuthSettings } from "./AuthSettings.ts";
import { AuthError } from "./AuthError.ts";
import { isUserStatus } from "./UserStatus.ts";

type Body = Record<string, unknown>;

export const AUTH_PREFIX = "/auth";

export class AuthEndpoints {
  readonly #settings: AuthSettings;
  readonly #users: UserStore;
  readonly #login?: LoginService;
  readonly #cookie: SessionCookie;
  readonly #knownRoles: () => string[];

  constructor({ settings, users, login, cookie, knownRoles = () => [] }: {
    settings: AuthSettings; users: UserStore; login?: LoginService; cookie: SessionCookie; knownRoles?: () => string[];
  }) {
    this.#settings = settings;
    this.#users = users;
    this.#login = login;
    this.#cookie = cookie;
    this.#knownRoles = knownRoles;
  }

  /** Whether a path is one of these routes. */
  serves(path: string) { return path === AUTH_PREFIX || path.startsWith(`${AUTH_PREFIX}/`); }

  /** The route's answer. A refusal is thrown as an AuthError; an unknown route answers 404. */
  async handle(method: string, path: string, principal: Principal | null, body: Body = {}): Promise<EndpointResult> {
    const [, , resource, id, extra, more] = path.split("/");
    const route = `${method.toUpperCase()} ${resource ?? ""}${id === undefined ? "" : id === "" ? "/" : "/:id"}${extra === undefined ? "" : `/${extra}`}`;
    if (more !== undefined) return { status: 404, body: { code: "not-found", message: "Not found" } };
    const userId = id ? decodeURIComponent(id) : "";

    switch (route) {
      case "GET settings": return { status: 200, body: { mode: this.#settings.mode, bypass: this.#settings.local && this.#settings.bypass } };
      case "GET me":
        if (!principal) throw AuthError.unauthenticated();
        return { status: 200, body: principal };
    }
    if (!this.#settings.local || !this.#login) return { status: 404, body: { code: "not-found", message: "There are no logins: AUTH_MODE is none." } };
    const login = this.#login;

    switch (route) {
      case "POST login": return this.#loggedIn(await login.login(body.email, body.password), body.token === true);
      case "POST login-as": return this.#loggedIn(await login.loginAs(body.userId), body.token === true);
      case "POST logout":
        if (principal && body.everywhere === true) await login.endSessions(principal.id);
        return { status: 204, setCookie: this.#cookie.clear() };
      case "POST password":
        return this.#loggedIn(await login.changePassword(this.#signedIn(principal).id, body.current, body.password), body.token === true);
      case "GET users": return { status: 200, body: await this.#userList(principal) };
      case "GET users/:id": this.#admin(principal); return { status: 200, body: (await this.#user(userId)).toProfile() };
      case "PATCH users/:id": return { status: 200, body: await this.#changeUser(this.#admin(principal), userId, body) };
      case "POST users/:id/password":
        this.#admin(principal);
        return { status: 200, body: (await login.setPassword(userId, body.password)).toProfile() };
    }
    return { status: 404, body: { code: "not-found", message: "Not found" } };
  }

  /**
   * The session, as its HttpOnly cookie. The token itself is in the answer only for a client that
   * asks for it (`token: true`: a bearer client, a script): a page never needs it, and a token in
   * a page's script is one an injected script could read.
   */
  #loggedIn({ user, session }: LoggedIn, withToken = false): EndpointResult {
    return { status: 200, setCookie: this.#cookie.set(session), body: { principal: Principal.ofUser(user), ...(withToken ? { token: session.token } : {}), expiresAt: session.expiresAt.toISOString() } };
  }

  /** The administrator sees every profile; with the bypass on, anyone sees who may be picked. */
  async #userList(principal: Principal | null) {
    const users = await this.#users.list();
    if (this.#isAdmin(principal)) return users.map((u) => u.toProfile());
    if (this.#settings.bypass) return users.filter((u) => u.canLogIn).map((u) => ({ id: u.id, name: u.name, email: u.email, roles: u.roles }));
    throw principal ? AuthError.forbidden("Only the user administrator lists the users.") : AuthError.unauthenticated();
  }

  async #changeUser(admin: Principal, userId: string, body: Body) {
    const user = await this.#user(userId);
    if (body.roles !== undefined) {
      if (!Array.isArray(body.roles) || body.roles.some((r) => typeof r !== "string")) throw AuthError.invalid("roles is a list of role names.");
      const known = this.#knownRoles();
      const unknown = known.length ? (body.roles as string[]).filter((r) => !known.includes(r)) : [];
      if (unknown.length) throw AuthError.invalid(`Unknown roles: ${unknown.join(", ")}.`);
      user.setOwnRoles(body.roles as string[]);
    }
    if (body.status !== undefined) {
      if (!isUserStatus(body.status)) throw AuthError.invalid(`status is active or disabled.`);
      if (user.id === admin.id && body.status !== user.status) throw AuthError.invalid("An administrator cannot disable themselves.");
      user.setStatus(body.status);
    }
    await this.#users.save(user);
    return user.toProfile();
  }

  #signedIn(principal: Principal | null): Principal {
    if (!principal) throw AuthError.unauthenticated();
    return principal;
  }

  #isAdmin(principal: Principal | null) {
    return !!principal && !!this.#settings.adminRole && principal.hasRole(this.#settings.adminRole);
  }

  #admin(principal: Principal | null): Principal {
    const signedIn = this.#signedIn(principal);
    if (!this.#settings.adminRole) throw AuthError.forbidden("No role manages users: AUTH_ADMIN_ROLE is not set.");
    if (!this.#isAdmin(signedIn)) throw AuthError.forbidden("Only the user administrator manages users.");
    return signedIn;
  }

  async #user(id: string) {
    const user = await this.#users.get(id);
    if (!user) throw AuthError.notFound("No such user.");
    return user;
  }
}
