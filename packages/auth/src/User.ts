// A user: the profile of a person who logs in, kept beside the business records. Its roles are its
// own plus those of its active links (the Employee, the Client Contact that are this person), so a
// person linked to two records holds both records' roles. The class keeps its own invariants; a
// UserStore only stores what it gives (`toData`).
import { randomUUID } from "node:crypto";
import type { UserData, UserLink, UserProfile } from "./types.ts";
import { UserStatus, type UserStatusValue } from "./UserStatus.ts";

/** An email as the login: trimmed and lower-cased, so one person is one user. */
export const normalizeEmail = (email: unknown) => String(email ?? "").trim().toLowerCase();

const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

export class User {
  #data: UserData;

  constructor(data: UserData) {
    this.#data = { ...data, roles: [...data.roles], links: data.links.map((link) => ({ ...link, roles: [...link.roles] })) };
  }

  /** A new, active user with no password, roles or links yet. */
  static create({ email, name, roles = [] }: { email: string; name?: string; roles?: string[] }): User {
    const login = normalizeEmail(email);
    const now = new Date().toISOString();
    return new User({ id: randomUUID(), email: login, name: name || login, roles: unique(roles), links: [], status: UserStatus.Active, sessionVersion: 1, createdAt: now, updatedAt: now });
  }

  get id() { return this.#data.id; }
  get email() { return this.#data.email; }
  get name() { return this.#data.name; }
  get status() { return this.#data.status; }
  get passwordHash() { return this.#data.passwordHash; }
  get sessionVersion() { return this.#data.sessionVersion; }
  /** The roles given to the user itself. */
  get ownRoles() { return [...this.#data.roles]; }
  get links(): UserLink[] { return this.#data.links.map((link) => ({ ...link, roles: [...link.roles] })); }
  get activeLinks(): UserLink[] { return this.links.filter((link) => link.active); }

  /** Every role the user holds now: its own and its active links'. */
  get roles(): string[] {
    return unique([...this.#data.roles, ...this.activeLinks.flatMap((link) => link.roles)]);
  }

  /** Whether it may log in: active, and holding some role. */
  get canLogIn() { return this.status === UserStatus.Active && this.roles.length > 0; }

  link(entity: string, id: string, roles: string[], active = true) {
    const existing = this.#data.links.find((l) => l.entity === entity && l.id === id);
    if (existing) Object.assign(existing, { roles: unique(roles), active });
    else this.#data.links.push({ entity, id, roles: unique(roles), active });
    this.#touch();
  }

  /** The link stays, inactive, so the record's history still names this user. */
  deactivateLink(entity: string, id: string) {
    const existing = this.#data.links.find((l) => l.entity === entity && l.id === id);
    if (existing && existing.active) { existing.active = false; this.#touch(); }
  }

  /** Removes the link altogether: the record now belongs to another user (its email changed). */
  unlink(entity: string, id: string) {
    const before = this.#data.links.length;
    this.#data.links = this.#data.links.filter((l) => !(l.entity === entity && l.id === id));
    if (this.#data.links.length !== before) this.#touch();
  }

  hasLink(entity: string, id: string) { return this.#data.links.some((l) => l.entity === entity && l.id === id); }

  rename(name: string) {
    if (name && name !== this.#data.name) { this.#data.name = name; this.#touch(); }
  }

  setOwnRoles(roles: string[]) { this.#data.roles = unique(roles); this.#touch(); }
  setStatus(status: UserStatusValue) { this.#data.status = status; this.#touch(); }

  /** A new password ends every session issued before it. */
  setPasswordHash(hash: string) {
    this.#data.passwordHash = hash;
    this.endSessions();
  }

  endSessions() { this.#data.sessionVersion += 1; this.#touch(); }

  #touch() { this.#data.updatedAt = new Date().toISOString(); }

  toData(): UserData {
    return { ...this.#data, roles: [...this.#data.roles], links: this.links };
  }

  /** What a client may see. */
  toProfile(): UserProfile {
    const { passwordHash, sessionVersion, ...profile } = this.toData();
    return { ...profile, hasPassword: !!passwordHash };
  }
}
