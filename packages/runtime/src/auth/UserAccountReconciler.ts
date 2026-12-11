// Brings the users up to date with the records at start: records written before the Feature was
// applied, or by the application's own migrations and seed (PostgreSQL, which the runtime never
// seeds), get their users; a record whose email or state changed outside the runtime gets its link
// moved or made inactive. It is the same provisioning a change does, so running it twice changes
// nothing.
import { AuthError, type UserProvisioner, type UserAccountMapping } from "@omnibuilder/auth";
import type { Store } from "../store/Store.ts";

export class UserAccountReconciler {
  readonly #store: Store;
  readonly #provisioner: UserProvisioner;
  readonly #mappings: UserAccountMapping[];
  readonly #transaction: <T>(work: () => Promise<T>) => Promise<T>;

  /** `transaction`: how to run it as one unit (the engine's, as the system, in an application); the store's by default. */
  constructor({ store, provisioner, mappings, transaction }: { store: Store; provisioner: UserProvisioner; mappings: UserAccountMapping[]; transaction?: <T>(work: () => Promise<T>) => Promise<T> }) {
    this.#store = store;
    this.#provisioner = provisioner;
    this.#mappings = mappings;
    this.#transaction = transaction ?? ((work) => store.transaction(work));
  }

  /**
   * Provisions every record of every mapped entity, in one transaction. A record the mapping refuses
   * (an email that is not one) is left without a user and reported, so one bad record does not stop
   * the application from starting.
   */
  async reconcile(): Promise<{ seen: number; refused: string[] }> {
    return this.#transaction(async () => {
      let seen = 0;
      const refused: string[] = [];
      for (const mapping of this.#mappings) {
        for (const record of await this.#store.all(mapping.entity)) {
          try { await this.#provisioner.recordSaved(mapping, record); seen++; }
          catch (error) {
            if (!(error instanceof AuthError)) throw error;
            refused.push(`${mapping.entity} ${mapping.recordId(record)}: ${error.message}`);
          }
        }
      }
      return { seen, refused };
    });
  }
}
