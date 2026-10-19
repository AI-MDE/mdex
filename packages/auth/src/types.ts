// The data shapes the package passes around: a user as stored, its links, a request as the
// Authenticator reads it, a session, and what an endpoint answers.
import type { UserStatusValue } from "./UserStatus.ts";

/** A business record that is this user (an Employee, a Client Contact), and the roles it gives. */
export type UserLink = {
  entity: string;
  id: string;
  roles: string[];
  /** False once the record is deleted or no longer meets its mapping's `active` condition. */
  active: boolean;
};

/** A user as a UserStore keeps it. */
export type UserData = {
  id: string;
  /** The login, lower-cased: one user per email. */
  email: string;
  name: string;
  /** The roles given to this user itself, beyond its links' roles (by an administrator, or the seed). */
  roles: string[];
  links: UserLink[];
  status: UserStatusValue;
  /** The PasswordHasher's hash; absent until a password is set. */
  passwordHash?: string;
  /** Raised to end every session issued before it (a password change, "log out everywhere"). */
  sessionVersion: number;
  createdAt: string;
  updatedAt: string;
};

/** What a user's profile shows to a client: never its password hash. */
export type UserProfile = Omit<UserData, "passwordHash" | "sessionVersion"> & { hasPassword: boolean };

/** A request, as the Authenticator needs it, whatever framework received it. */
export type AuthRequest = {
  headers: Record<string, string | string[] | undefined>;
};

/** What a session token carries, signed. */
export type SessionClaims = {
  /** The user's id. */
  sub: string;
  /** The user's sessionVersion when it was issued. */
  ver: number;
  /** Issued and expires, in seconds since the epoch. */
  iat: number;
  exp: number;
};

/** A session a login issued: the token, when it ends, and who it is for. */
export type Session = { token: string; expiresAt: Date };

/** An endpoint's answer: its status and body, and the cookie to set (a login) or clear (a logout). */
export type EndpointResult = {
  status: number;
  body?: unknown;
  setCookie?: string;
};
