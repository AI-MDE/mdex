// The package's composition root: given the settings and where the users are kept, it makes the
// parts once and wires them (the hasher, the session codec and cookie, the Authenticator, the
// login service, the provisioner, the seed, the endpoints). An adapter (node:http, NestJS) is given
// an Auth and uses only these. An application replaces a part by passing its own (`authenticator`).
import { AuthSettings } from "./AuthSettings.ts";
import type { UserStore } from "./UserStore.ts";
import type { Authenticator } from "./Authenticator.ts";
import type { AuthRequest } from "./types.ts";
import type { Principal } from "./Principal.ts";
import { PasswordHasher } from "./PasswordHasher.ts";
import { SessionCodec } from "./SessionCodec.ts";
import { SessionCookie } from "./SessionCookie.ts";
import { SessionAuthenticator } from "./SessionAuthenticator.ts";
import { NamedRoleAuthenticator } from "./NamedRoleAuthenticator.ts";
import { LoginService } from "./LoginService.ts";
import { UserProvisioner } from "./UserProvisioner.ts";
import { UserSeed } from "./UserSeed.ts";
import { AuthEndpoints } from "./AuthEndpoints.ts";

export type AuthOptions = {
  settings: AuthSettings;
  users: UserStore;
  /** The Authorization's role names, to refuse an unknown one given to a user. */
  knownRoles?: () => string[];
  hasher?: PasswordHasher;
  authenticator?: Authenticator;
  cookieName?: string;
};

export class Auth {
  readonly settings: AuthSettings;
  readonly users: UserStore;
  readonly hasher: PasswordHasher;
  readonly cookie: SessionCookie;
  /** Only in AUTH_MODE=local: there are no sessions otherwise. */
  readonly codec?: SessionCodec;
  readonly login?: LoginService;
  readonly authenticator: Authenticator;
  readonly provisioner: UserProvisioner;
  readonly seed: UserSeed;
  readonly endpoints: AuthEndpoints;

  constructor({ settings, users, knownRoles, hasher = new PasswordHasher(), authenticator, cookieName }: AuthOptions) {
    this.settings = settings;
    this.users = users;
    this.hasher = hasher;
    this.cookie = new SessionCookie({ name: cookieName, secure: settings.secureCookie });
    if (settings.local) {
      this.codec = new SessionCodec({ secret: settings.secret, lifetimeSeconds: settings.sessionSeconds });
      this.login = new LoginService({ users, hasher, codec: this.codec, settings });
    }
    this.authenticator = authenticator
      ?? (this.codec ? new SessionAuthenticator({ users, codec: this.codec, cookie: this.cookie }) : new NamedRoleAuthenticator());
    this.provisioner = new UserProvisioner(users);
    this.seed = new UserSeed({ users, hasher });
    this.endpoints = new AuthEndpoints({ settings, users, login: this.login, cookie: this.cookie, knownRoles });
  }

  authenticate(request: AuthRequest): Promise<Principal | null> { return this.authenticator.authenticate(request); }
}
