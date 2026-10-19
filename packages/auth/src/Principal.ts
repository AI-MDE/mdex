// Who is calling: what authentication hands to everything after it (authorization, history,
// createdBy, "my work"). Built from a user, or for the system and the development role picker.
import type { User } from "./User.ts";

/** A business record the principal is: `{ entity: "Employee", id: "e1" }`. */
export type PrincipalRecord = { entity: string; id: string };

export class Principal {
  readonly id: string;
  readonly name: string;
  readonly email?: string;
  readonly roles: string[];
  readonly records: PrincipalRecord[];

  constructor({ id, name, email, roles = [], records = [] }: { id: string; name: string; email?: string; roles?: string[]; records?: PrincipalRecord[] }) {
    this.id = id;
    this.name = name;
    this.email = email;
    this.roles = [...roles];
    this.records = records.map((r) => ({ ...r }));
  }

  /** The principal of a user: every role it holds now, and the records it actively is. */
  static ofUser(user: User): Principal {
    return new Principal({ id: user.id, name: user.name, email: user.email, roles: user.roles, records: user.activeLinks.map(({ entity, id }) => ({ entity, id })) });
  }

  /** In `AUTH_MODE=none`: the role and actor the caller names, trusted as sent. */
  static named(actor: string | undefined, role: string | undefined): Principal {
    const id = actor || "Workbench user";
    return new Principal({ id, name: id, roles: role ? [role] : [] });
  }

  hasRole(role: string) {
    const wanted = role.toLowerCase();
    return this.roles.some((r) => r.toLowerCase() === wanted);
  }

  /** The id of the record of this entity the principal is, if any (the Employee who is me). */
  recordOf(entity: string) { return this.records.find((r) => r.entity === entity)?.id; }

  toJSON() { return { id: this.id, name: this.name, email: this.email, roles: this.roles, records: this.records }; }
}
