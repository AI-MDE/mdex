// Keeps the users in step with the records that are people. The host calls it when such a record is
// created, changed or removed, in that change's transaction, so the record and its user change
// together or not at all:
//   - saved: the user with the record's email is found, or created, and linked to it; a changed
//     email moves the link to the user with the new one; the name follows the record;
//   - removed, or no longer active: the link is kept, inactive, so history still names the user.
// One person is one user: two records with the same email (an Employee and a Client Contact) link
// to the same user, which holds both records' roles.
//
// Linking a record to a user who already exists gives that user the record's roles, so it is not
// for whoever may write the record: the host says whether the one making the change may
// (`mayLinkExisting`: the system, the user administrator). Anyone else may only give a record a new
// user, which has no password until it is given one, or keep the user it has.
import { User } from "./User.ts";
import { AuthError } from "./AuthError.ts";
import type { UserStore } from "./UserStore.ts";
import type { UserAccountMapping } from "./UserAccountMapping.ts";

type RecordData = Record<string, unknown>;

export class UserProvisioner {
  readonly #store: UserStore;

  constructor(store: UserStore) {
    this.#store = store;
  }

  /**
   * After a record is created or changed. Returns its user, or undefined when it has no email.
   * `mayLinkExisting` false: linking the record to another user who already exists is refused.
   */
  async recordSaved(mapping: UserAccountMapping, record: RecordData, { mayLinkExisting = true }: { mayLinkExisting?: boolean } = {}): Promise<User | undefined> {
    const id = mapping.recordId(record);
    const email = mapping.emailOf(record);
    const current = await this.#store.findByRecord(mapping.entity, id);

    if (!email) {
      // No login any more: the record can no longer log in as anyone.
      if (current) { current.deactivateLink(mapping.entity, id); await this.#store.save(current); }
      return undefined;
    }

    const name = mapping.nameOf(record);
    let user = current?.email === email ? current : await this.#store.findByEmail(email);
    if (user && user.id !== current?.id && !mayLinkExisting) {
      throw AuthError.forbidden(`${email} is the login of an existing user: only the user administrator links a record to an existing user, which gives it the record's roles.`);
    }
    if (current && current.id !== user?.id) {
      current.unlink(mapping.entity, id);
      await this.#store.save(current);
    }
    user ??= User.create({ email, name });
    user.link(mapping.entity, id, mapping.roles, mapping.isActive(record));
    user.rename(name);
    await this.#store.save(user);
    return user;
  }

  /** After a record is deleted. */
  async recordRemoved(mapping: UserAccountMapping, record: RecordData): Promise<void> {
    const id = mapping.recordId(record);
    const user = await this.#store.findByRecord(mapping.entity, id);
    if (!user) return;
    user.deactivateLink(mapping.entity, id);
    await this.#store.save(user);
  }
}
