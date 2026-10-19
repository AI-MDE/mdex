// Logging in and passwords. Every way in ends the same: a session signed by the SessionCodec, for a
// user who may log in. The development bypass (`loginAs`) skips only the password check: it issues
// the same session a login does, so development runs the same path as production.
import { timingSafeEqual } from "node:crypto";
import { normalizeEmail, type User } from "./User.ts";
import type { UserStore } from "./UserStore.ts";
import type { PasswordHasher } from "./PasswordHasher.ts";
import type { SessionCodec } from "./SessionCodec.ts";
import type { AuthSettings } from "./AuthSettings.ts";
import type { Session } from "./types.ts";
import { AuthError } from "./AuthError.ts";

const WRONG = "The email or password is not right.";
const sameText = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export type LoggedIn = { user: User; session: Session };

export class LoginService {
  readonly #users: UserStore;
  readonly #hasher: PasswordHasher;
  readonly #codec: SessionCodec;
  readonly #settings: AuthSettings;
  /** Verified against when there is no such user, so a wrong email takes as long as a wrong password. */
  #decoy?: Promise<string>;

  constructor({ users, hasher, codec, settings }: { users: UserStore; hasher: PasswordHasher; codec: SessionCodec; settings: AuthSettings }) {
    this.#users = users;
    this.#hasher = hasher;
    this.#codec = codec;
    this.#settings = settings;
  }

  async login(email: unknown, password: unknown): Promise<LoggedIn> {
    if (typeof password !== "string" || !password) throw AuthError.invalid("Give the email and the password.");
    const user = await this.#users.findByEmail(normalizeEmail(email));
    if (!user || !(await this.#passwordHolds(user, password))) throw AuthError.unauthenticated(WRONG);
    return this.#issue(user);
  }

  /** The development bypass: in as this user, no password. Refused unless AUTH_BYPASS is on. */
  async loginAs(userId: unknown): Promise<LoggedIn> {
    if (!this.#settings.bypass) throw AuthError.forbidden("Logging in without a password is not enabled.");
    const user = await this.#users.get(String(userId ?? ""));
    if (!user) throw AuthError.notFound("No such user.");
    return this.#issue(user);
  }

  /** The user's own change: the current password (or the development one, before it has its own). */
  async changePassword(userId: string, current: unknown, next: unknown): Promise<LoggedIn> {
    const user = await this.#required(userId);
    if (typeof current !== "string" || !(await this.#passwordHolds(user, current))) throw AuthError.unauthenticated("The current password is not right.");
    return this.#issue(await this.#setPassword(user, next));
  }

  /** An administrator's reset. Every session the user had ends. */
  async setPassword(userId: string, next: unknown): Promise<User> {
    return this.#setPassword(await this.#required(userId), next);
  }

  /** Ends every session the user has. */
  async endSessions(userId: string): Promise<void> {
    const user = await this.#required(userId);
    user.endSessions();
    await this.#users.save(user);
  }

  async #setPassword(user: User, next: unknown) {
    this.#hasher.assertAcceptable(next);
    user.setPasswordHash(await this.#hasher.hash(next));
    await this.#users.save(user);
    return user;
  }

  async #passwordHolds(user: User | undefined, password: string) {
    if (user?.passwordHash) return this.#hasher.verify(password, user.passwordHash);
    const dev = this.#settings.production ? undefined : this.#settings.devPassword;
    this.#decoy ??= this.#hasher.hash("decoy-password-never-matches");
    await this.#hasher.verify(password, await this.#decoy);
    return !!user && !!dev && sameText(password, dev);
  }

  #issue(user: User): LoggedIn {
    if (!user.canLogIn) throw AuthError.unauthenticated("This user cannot log in: it is disabled or holds no role.");
    return { user, session: this.#codec.issue(user) };
  }

  async #required(userId: string) {
    const user = await this.#users.get(userId);
    if (!user) throw AuthError.notFound("No such user.");
    return user;
  }
}
