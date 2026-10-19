// One entity's `user-account` Feature: its records are people who log in. It says how a record
// gives its user's login (`email`), name (`name`, else the record's label) and roles, and whether
// its link is active. The `active` condition is the host's to evaluate (the runtime evaluates its
// design conditions), so it is given here as a predicate, not interpreted.
import { normalizeEmail } from "./User.ts";
import { AuthError } from "./AuthError.ts";

type RecordData = Record<string, unknown>;

/** The Feature's configuration, as the design gives it. */
export type UserAccountConfig = {
  email: string;
  name?: string;
  roles?: string[];
  /** A record with no email is refused, rather than having no user. */
  required?: boolean;
};

export class UserAccountMapping {
  readonly entity: string;
  readonly key: string;
  readonly emailAttribute: string;
  readonly nameAttribute?: string;
  readonly roles: string[];
  readonly required: boolean;
  readonly #isActive: (record: RecordData) => boolean;
  readonly #label: (record: RecordData) => string;

  constructor({ entity, key = "id", config, isActive = () => true, label = () => "" }: {
    entity: string; key?: string; config: UserAccountConfig;
    isActive?: (record: RecordData) => boolean; label?: (record: RecordData) => string;
  }) {
    if (!config?.email) throw new Error(`${entity}: the user-account Feature names no email attribute`);
    this.entity = entity;
    this.key = key;
    this.emailAttribute = config.email;
    this.nameAttribute = config.name;
    this.roles = [...(config.roles ?? [])];
    this.required = config.required === true;
    this.#isActive = isActive;
    this.#label = label;
  }

  recordId(record: RecordData) { return String(record[this.key] ?? ""); }

  /** The record's login, normalized; "" when it has none (refused when `required`). */
  emailOf(record: RecordData) {
    const email = normalizeEmail(record[this.emailAttribute]);
    if (!email && this.required) throw AuthError.invalid(`${this.entity} needs ${this.emailAttribute}: it is how this person logs in.`);
    if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw AuthError.invalid(`${this.entity} ${this.emailAttribute} "${email}" is not an email address.`);
    return email;
  }

  nameOf(record: RecordData) {
    const named = this.nameAttribute ? record[this.nameAttribute] : undefined;
    return String(named ?? "").trim() || this.#label(record) || this.emailOf(record);
  }

  isActive(record: RecordData) { return this.#isActive(record); }
}
