// The users, kept by the runtime in the application's own store (JSON or PostgreSQL), as its
// documents of the collection `users`: beside the records and in the same transactions, so a record
// and its user are stored together or not at all. Not an entity: no /api/User, no page; they are
// managed through /auth.
import { User, AuthError, type UserStore, type UserData } from "@omnibuilder/auth";
import type { Store } from "../store/Store.ts";

export const USERS = "users";

export class RuntimeUserStore implements UserStore {
  readonly #store: Store;

  constructor(store: Store) {
    this.#store = store;
  }

  async get(id: string) {
    const data = await this.#store.document(USERS, id);
    return data ? new User(data as UserData) : undefined;
  }

  async findByEmail(email: string) { return (await this.list()).find((u) => u.email === email); }

  async findByRecord(entity: string, id: string) { return (await this.list()).find((u) => u.hasLink(entity, id)); }

  async list() { return (await this.#store.documents(USERS)).map((data) => new User(data as UserData)); }

  async save(user: User) {
    const holder = await this.findByEmail(user.email);
    if (holder && holder.id !== user.id) throw AuthError.conflict(`The email ${user.email} belongs to another user.`);
    await this.#store.putDocument(USERS, user.id, user.toData());
  }
}
