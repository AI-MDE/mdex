// The runtime's Authorizer: the generated grants (authorization.json, by role, one granting enough),
// then the own-records-only Feature of an entity that applies it (method/optional-features/security/
// own-records-only.md): for the roles it limits, a principal reads and changes only its own records.
//
// "Its own" is a record that is the principal's (the Employee who is me), or one that refers to it
// (an assignment whose `assigns` is me), through the records a user is linked to (`principal.records`,
// from the user-account Feature). The Feature's `owner` names the attributes; without it, the entity
// itself when it applies user-account, else every reference to an entity that does.
import type { EntityDefinition, EntityMap } from "../meta/model-types.ts";
import type { Principal, Rec } from "../entity/types.ts";
import type { Authorizer, Decision, Restriction } from "./Authorizer.ts";
import { authorizationDecision } from "./authorization.ts";

/** The record itself is the principal's (it applies user-account), not a reference from it. */
export const SELF = "$self";
const OWN_RECORDS_ONLY = "own-records-only";
const USER_ACCOUNT = "user-account";

type Scope = { roles: string[] | null; owner: string[] };

export class GrantAuthorizer implements Authorizer {
  readonly #entities: EntityMap;
  readonly #scopes = new Map<string, Scope | null>();

  /** Reads every entity's own-records-only scope now: one that nothing can own stops the start, not a request. */
  constructor(entities: EntityMap) {
    this.#entities = entities;
    for (const entity of entities.values()) this.#scopeOf(entity);
  }

  authorize(principal: Principal, entity: EntityDefinition, operation: string, record?: Rec): Decision {
    const granted = authorizationDecision(entity, operation, principal.roles, record);
    if (!granted.allowed) return granted;
    const scope = this.#limit(principal, entity);
    if (!scope || !record) return granted;
    return this.#owns(principal, entity, scope, record)
      ? granted
      : { allowed: false, reason: `${principal.roles.join(", ")} may ${operation} only their own ${entity.plural ?? entity.name} (own-records-only).` };
  }

  restrict(principal: Principal, entity: EntityDefinition): Restriction | null {
    const scope = this.#limit(principal, entity);
    return scope ? (record: Rec) => this.#owns(principal, entity, scope, record) : null;
  }

  /** The entity's own-records-only scope when it limits this principal: every role it holds is one the Feature limits. */
  #limit(principal: Principal, entity: EntityDefinition): Scope | null {
    const scope = this.#scopeOf(entity);
    if (!scope) return null;
    if (!scope.roles) return scope;
    const limited = new Set(scope.roles.map((r) => r.toLowerCase()));
    return principal.roles.length && principal.roles.every((r) => limited.has(r.toLowerCase())) ? scope : null;
  }

  #owns(principal: Principal, entity: EntityDefinition, scope: Scope, record: Rec): boolean {
    const mine = principal.records ?? [];
    return scope.owner.some((attribute) => {
      if (attribute === SELF) return mine.some((r) => r.entity === entity.name && r.id === String(record[entity.key || "id"]));
      const target = entity.attributes?.[attribute]?.entity;
      return !!target && record[attribute] != null && mine.some((r) => r.entity === target && r.id === String(record[attribute]));
    });
  }

  /** The Feature's configuration on the entity, read once: its roles, and what makes a record one's own. */
  #scopeOf(entity: EntityDefinition): Scope | null {
    if (this.#scopes.has(entity.name)) return this.#scopes.get(entity.name)!;
    const config = entity.features?.[OWN_RECORDS_ONLY] as boolean | { enabled?: boolean; roles?: string[]; owner?: string | string[] } | undefined;
    let scope: Scope | null = null;
    if (config && (config === true || config.enabled !== false)) {
      const given = config === true ? undefined : config.owner;
      const owner = given ? ([] as string[]).concat(given) : this.#defaultOwner(entity);
      if (!owner.length) throw new Error(`${entity.name} applies ${OWN_RECORDS_ONLY}, but nothing makes a record someone's own: give the Feature's \`owner\` (an attribute referring to an entity that applies ${USER_ACCOUNT}, or "${SELF}")`);
      for (const a of owner) {
        if (a !== SELF && entity.attributes?.[a]?.type !== "reference") throw new Error(`${entity.name}'s ${OWN_RECORDS_ONLY} owner "${a}" is not one of its references`);
      }
      scope = { roles: config === true || !config.roles ? null : [].concat(config.roles as never), owner };
    }
    this.#scopes.set(entity.name, scope);
    return scope;
  }

  #defaultOwner(entity: EntityDefinition): string[] {
    const isPerson = (e?: EntityDefinition) => {
      const c = e?.features?.[USER_ACCOUNT] as boolean | { enabled?: boolean } | undefined;
      return !!c && (c === true || c.enabled !== false);
    };
    if (isPerson(entity)) return [SELF];
    return Object.entries(entity.attributes ?? {})
      .filter(([, spec]) => spec.type === "reference" && isPerson(this.#entities.get(spec.entity as string)))
      .map(([name]) => name);
  }
}
