// Where the users are kept. The package never stores anything itself: the MDE runtime implements
// this over its own store (JSON or PostgreSQL), a NestJS application over its database, a test with
// MemoryUserStore. A store saves what a User gives (`toData`) and gives back Users.
import type { User } from "./User.ts";

export interface UserStore {
  get(id: string): Promise<User | undefined>;
  /** By the login, already normalized (normalizeEmail). */
  findByEmail(email: string): Promise<User | undefined>;
  /** The user linked to a business record, active or not. */
  findByRecord(entity: string, id: string): Promise<User | undefined>;
  list(): Promise<User[]>;
  /** Inserts or replaces the user. An email already held by another user is a conflict. */
  save(user: User): Promise<void>;
}
