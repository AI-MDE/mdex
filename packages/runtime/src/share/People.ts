// The team members a person may send a message or a share to (GET /api/people?q=): the application's users who may
// log in, by name, with their roles; never their email.
import type { UserStore, User } from "@omnibuilder/auth";

export type TeamMember = { id: string; name: string; roles: string[] };

export class People {
  /** At most this many in one answer: a search box asks again as the person types. */
  static readonly LIMIT = 50;
  readonly #users: UserStore;

  constructor(users: UserStore) {
    this.#users = users;
  }

  /** Those who may log in whose name holds `q` (any case), by name. */
  async search(q = ""): Promise<TeamMember[]> {
    const wanted = q.trim().toLowerCase();
    return (await this.#users.list())
      .filter((u) => u.canLogIn && (!wanted || u.name.toLowerCase().includes(wanted)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, People.LIMIT)
      .map((u) => People.#member(u));
  }

  /** The members with these ids, each once; an id that names no one who may log in is left out. */
  async withIds(ids: readonly string[]): Promise<TeamMember[]> {
    const members: TeamMember[] = [];
    for (const id of new Set(ids)) {
      const user = await this.#users.get(id);
      if (user?.canLogIn) members.push(People.#member(user));
    }
    return members;
  }

  static #member(user: User): TeamMember {
    return { id: user.id, name: user.name, roles: user.roles };
  }
}
