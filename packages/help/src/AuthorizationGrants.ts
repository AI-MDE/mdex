// Who may do what, from the application's Authorization (specs/design/authorization.json, which
// `mde authorization` derives from the use cases): `{ <Entity>: { <operation>: [roles] }, roles }`.
// A server with an authorizer of its own (the MDE runtime) gives the help its answers instead.
import fs from "node:fs";
import type { Caller, Grants } from "./types.ts";

type File = Record<string, unknown> & { roles?: Record<string, { title?: string }> };

export class AuthorizationGrants {
  readonly #file: File | null;

  constructor(file: File | null) {
    this.#file = file;
  }

  static fromFile(path: string): AuthorizationGrants {
    try { return new AuthorizationGrants(JSON.parse(fs.readFileSync(path, "utf8"))); } catch { return new AuthorizationGrants(null); }
  }

  /** Whether the caller may run `entity.operation`: with no Authorization yet, every operation is open, as the runtime has it. */
  readonly allows: Grants = (caller, entity, operation) => {
    if (caller?.all || !this.#file) return true;
    const roles = (this.#file[entity] as Record<string, string[]> | undefined)?.[operation];
    return !!roles && PageAccess.holdsAny(caller, roles);
  };
}

/** Whether a caller may open a page: it names no roles, or the caller holds one of them. */
export class PageAccess {
  static mayOpen(caller: Caller, roles: unknown): boolean {
    if (caller?.all || !Array.isArray(roles) || !roles.length) return true;
    return PageAccess.holdsAny(caller, roles as string[]);
  }

  static holdsAny(caller: Caller, roles: string[]): boolean {
    const held = new Set((caller?.roles ?? []).map((r) => r.toLowerCase()));
    return roles.some((r) => held.has(String(r).toLowerCase()));
  }
}
