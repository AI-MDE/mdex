// The super-user (AUTH_SUPER_USER_ROLE, mde specs/design/framework/super-user.md): a person holding that role passes
// every authorization check: every operation of every entity, whatever the grants say, and every record, whatever the
// application's own restrictions. It wraps the application's Authorizer (GrantAuthorizer, or one of the application's
// own), so the application's decisions still hold for everyone else.
//
// What it does not bypass: business rules, constraints, state transitions, and validation. A super-user cannot do what
// no one may do, only what no role of theirs was granted. Each operation the wrapped Authorizer would have refused is
// logged (who, what, and the refusal it passed), so every use of the bypass can be traced.
import type { EntityDefinition } from "../meta/model-types.ts";
import type { Principal, Rec } from "../entity/types.ts";
import type { Authorizer, Decision, Restriction } from "./Authorizer.ts";
import type { Logger } from "../services/Logger.ts";

export class SuperUserAuthorizer implements Authorizer {
  static readonly READS = new Set(["get", "list"]);
  readonly #inner: Authorizer;
  readonly #role: string;
  readonly #log?: Logger;

  constructor(inner: Authorizer, role: string, log?: Logger) {
    this.#inner = inner;
    this.#role = role.trim().toLowerCase();
    this.#log = log;
  }

  /** The Authorizer to use: this one around `inner` when a super-user role is configured; else `inner` itself. */
  static around(inner: Authorizer, role: string | undefined, log?: Logger): Authorizer {
    return role?.trim() ? new SuperUserAuthorizer(inner, role, log) : inner;
  }

  /** Whether the principal holds the super-user role (any case). */
  isSuperUser(principal: Principal): boolean {
    return (principal.roles ?? []).some((r) => String(r).trim().toLowerCase() === this.#role);
  }

  authorize(principal: Principal, entity: EntityDefinition, operation: string, record?: Rec): Decision {
    const decision = this.#inner.authorize(principal, entity, operation, record);
    if (decision.allowed || !this.isSuperUser(principal)) return decision;
    // A change at info, always; a read (a list, a record, a reference's label) at debug: there is one per reference shown.
    const line = `${principal.id} passed ${entity.name}.${operation}: ${decision.reason}`;
    if (SuperUserAuthorizer.READS.has(operation)) this.#log?.debug(line); else this.#log?.info(line);
    return { allowed: true, reason: `Super-user (${decision.reason})` };
  }

  restrict(principal: Principal, entity: EntityDefinition): Restriction | null {
    return this.isSuperUser(principal) ? null : this.#inner.restrict(principal, entity);
  }
}
