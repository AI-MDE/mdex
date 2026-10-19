// A UserStore in memory: for tests, and for an application that keeps no users between runs.
import { User } from "./User.ts";
import type { UserData } from "./types.ts";
import type { UserStore } from "./UserStore.ts";
import { AuthError } from "./AuthError.ts";

export class MemoryUserStore implements UserStore {
  readonly #users = new Map<string, UserData>();

  constructor(users: User[] = []) {
    for (const user of users) this.#users.set(user.id, user.toData());
  }

  async get(id: string) { return this.#wrap(this.#users.get(id)); }

  async findByEmail(email: string) {
    return this.#wrap([...this.#users.values()].find((u) => u.email === email));
  }

  async findByRecord(entity: string, id: string) {
    return this.#wrap([...this.#users.values()].find((u) => u.links.some((l) => l.entity === entity && l.id === id)));
  }

  async list() { return [...this.#users.values()].map((data) => new User(data)); }

  async save(user: User) {
    const holder = [...this.#users.values()].find((u) => u.email === user.email && u.id !== user.id);
    if (holder) throw AuthError.conflict(`The email ${user.email} belongs to another user.`);
    this.#users.set(user.id, user.toData());
  }

  #wrap(data: UserData | undefined) { return data ? new User(data) : undefined; }
}
