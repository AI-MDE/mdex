// The configuration, from the environment, checked once at start: an application that asks for
// local logins without a secret, or for the development bypass in production, does not start.
//
//   AUTH_MODE           none | local (default: local when an entity applies user-account, else none)
//   AUTH_SECRET         the key sessions are signed with; required in local, at least 32 characters
//   AUTH_SESSION_HOURS  how long a session lasts (default 12)
//   AUTH_BYPASS         1: log in as any user without a password (development only: NODE_ENV=development or test)
//   AUTH_DEV_PASSWORD   the password of every user who has none yet (development only: NODE_ENV=development or test)
//   AUTH_ADMIN_ROLE     the role that manages users (roles, status, passwords)
//   AUTH_SUPER_USER_ROLE  the role that passes every authorization check (the runtime's SuperUserAuthorizer); business
//                       rules still hold. With AUTH_MODE=none only in development: there, anyone may name any role.
//   AUTH_COOKIE_SECURE  1: the session cookie only travels over HTTPS (default: 1 in production)
import { AuthMode, type AuthModeValue } from "./AuthMode.ts";

type Environment = Record<string, string | undefined>;
const on = (value: string | undefined) => ["1", "true", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());

export class AuthSettings {
  static readonly MIN_SECRET_LENGTH = 32;
  readonly mode: AuthModeValue;
  readonly secret: string;
  readonly sessionHours: number;
  readonly bypass: boolean;
  readonly devPassword?: string;
  readonly adminRole?: string;
  readonly superUserRole?: string;
  readonly production: boolean;
  /** Whether this is a development (or test) run, said so explicitly: the only one the bypass and the development password are for. */
  readonly development: boolean;
  readonly secureCookie: boolean;

  constructor(settings: { mode: AuthModeValue; secret?: string; sessionHours?: number; bypass?: boolean; devPassword?: string; adminRole?: string; superUserRole?: string; production?: boolean; development?: boolean; secureCookie?: boolean }) {
    this.mode = settings.mode;
    this.secret = settings.secret ?? "";
    this.sessionHours = settings.sessionHours ?? 12;
    this.bypass = settings.bypass ?? false;
    this.devPassword = settings.devPassword || undefined;
    this.adminRole = settings.adminRole || undefined;
    this.superUserRole = settings.superUserRole?.trim() || undefined;
    this.production = settings.production ?? false;
    this.development = settings.development ?? !this.production;
    this.secureCookie = settings.secureCookie ?? this.production;
    this.#validate();
  }

  /** From the environment. `usersMapped`: whether some entity applies user-account (the default mode). */
  static fromEnvironment(env: Environment = process.env, { usersMapped = false }: { usersMapped?: boolean } = {}): AuthSettings {
    const given = String(env.AUTH_MODE ?? "").trim().toLowerCase();
    if (given && !Object.values(AuthMode).includes(given as AuthModeValue)) throw new Error(`AUTH_MODE "${env.AUTH_MODE}" is not one of ${Object.values(AuthMode).join(", ")}`);
    const hours = env.AUTH_SESSION_HOURS ? Number(env.AUTH_SESSION_HOURS) : undefined;
    return new AuthSettings({
      mode: (given as AuthModeValue) || (usersMapped ? AuthMode.Local : AuthMode.None),
      secret: env.AUTH_SECRET,
      sessionHours: hours,
      bypass: on(env.AUTH_BYPASS),
      devPassword: env.AUTH_DEV_PASSWORD,
      adminRole: env.AUTH_ADMIN_ROLE,
      superUserRole: env.AUTH_SUPER_USER_ROLE,
      production: env.NODE_ENV === "production",
      // Fail closed: a server whose NODE_ENV is not set is not taken for a developer's machine.
      development: ["development", "test"].includes(String(env.NODE_ENV ?? "").trim().toLowerCase()),
      secureCookie: env.AUTH_COOKIE_SECURE === undefined ? undefined : on(env.AUTH_COOKIE_SECURE),
    });
  }

  get local() { return this.mode === AuthMode.Local; }
  get sessionSeconds() { return Math.round(this.sessionHours * 3600); }

  #validate() {
    if (!(this.sessionHours > 0)) throw new Error("AUTH_SESSION_HOURS must be a positive number");
    // With no logins the caller names its role: anyone could be the super-user. Only where someone said it is development.
    if (this.superUserRole && this.mode === AuthMode.None && !this.development) throw new Error("AUTH_SUPER_USER_ROLE with AUTH_MODE=none needs NODE_ENV=development (or test): with no logins anyone may name the super-user role");
    if (this.mode !== AuthMode.Local) return;
    if (this.secret.length < AuthSettings.MIN_SECRET_LENGTH) throw new Error(`AUTH_SECRET is required for AUTH_MODE=local, at least ${AuthSettings.MIN_SECRET_LENGTH} characters`);
    if (this.production && this.bypass) throw new Error("AUTH_BYPASS is refused when NODE_ENV=production");
    if (this.production && this.devPassword) throw new Error("AUTH_DEV_PASSWORD is refused when NODE_ENV=production");
    // Logging in as anyone, or with one password for everyone, only where someone said it is development.
    if (this.bypass && !this.development) throw new Error("AUTH_BYPASS needs NODE_ENV=development (or test): it lets anyone log in as any user");
    if (this.devPassword && !this.development) throw new Error("AUTH_DEV_PASSWORD needs NODE_ENV=development (or test): it is every new user's password");
  }
}
