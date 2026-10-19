// Users a seed gives directly (`$users`): people who are no business record, an administrator. Each
// is created once, by its email; a user already there keeps what it has (its password, its roles),
// so restarting with the same seed changes nothing.
import { User, normalizeEmail } from "./User.ts";
import type { UserStore } from "./UserStore.ts";
import type { PasswordHasher } from "./PasswordHasher.ts";

export type SeedUser = { email: string; name?: string; roles?: string[]; password?: string };

export class UserSeed {
  readonly #users: UserStore;
  readonly #hasher: PasswordHasher;

  constructor({ users, hasher }: { users: UserStore; hasher: PasswordHasher }) {
    this.#users = users;
    this.#hasher = hasher;
  }

  /** Creates the seed's users not there yet; returns how many it created. */
  async load(seedUsers: SeedUser[] = []): Promise<number> {
    let created = 0;
    for (const given of seedUsers) {
      const email = normalizeEmail(given.email);
      if (!email) throw new Error("A seed user needs an email");
      if (await this.#users.findByEmail(email)) continue;
      const user = User.create({ email, name: given.name, roles: given.roles });
      if (given.password) user.setPasswordHash(await this.#hasher.hash(given.password));
      await this.#users.save(user);
      created++;
    }
    return created;
  }
}
