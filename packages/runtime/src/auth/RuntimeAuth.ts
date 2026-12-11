// Who is calling the runtime, from the request: the principal @omnibuilder/auth authenticates, and
// whether the development bypass applies. It also answers the /auth routes (login, logout, me, the
// users). The HTTP layer asks it for every request and hands the engine what it gives.
//
//   AUTH_MODE=none   the caller names its actor and role (x-actor, x-role), trusted as sent;
//                    no predictable authorization-bypass token is accepted.
//   AUTH_MODE=local  the session (cookie or bearer token) gives the principal; none is null (401).
//                    The bypass is honoured only with the Workbench's token, the one the runtime
//                    wrote at start (server.ts), never with a value any caller may send.
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Auth, AuthSettings, AuthMode, MemoryUserStore, Principal } from "@omnibuilder/auth";
import { NodeAuthRoutes } from "@omnibuilder/auth/node";
import type { Caller } from "../engine/Caller.ts";

export const BYPASS_HEADER = "x-mde-bypass-authorization";

const sameText = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const header = (req: IncomingMessage, name: string) => {
  const value = req.headers[name];
  return String((Array.isArray(value) ? value[0] : value) ?? "").trim();
};

export class RuntimeAuth {
  readonly auth: Auth;
  readonly #routes: NodeAuthRoutes;
  readonly #workbenchToken?: string;

  constructor({ auth, workbenchToken }: { auth: Auth; workbenchToken?: string }) {
    this.auth = auth;
    this.#routes = new NodeAuthRoutes(auth);
    this.#workbenchToken = workbenchToken || undefined;
  }

  /** No logins: the caller names its role (an engine served without an Auth, as the Workbench embeds it). */
  static none(): RuntimeAuth {
    return new RuntimeAuth({ auth: new Auth({ settings: new AuthSettings({ mode: AuthMode.None }), users: new MemoryUserStore() }) });
  }

  get local() { return this.auth.settings.local; }

  /** The caller, or null when a login is needed and the request carries none. */
  async callerOf(req: IncomingMessage): Promise<Caller | null> {
    const principal = await this.auth.authenticate({ headers: req.headers });
    if (this.#bypassed(req)) return { principal: principal ?? Principal.named(header(req, "x-actor") || undefined, header(req, "x-role") || undefined), bypass: true };
    return principal ? { principal } : null;
  }

  /** Answers the request when it is an /auth route. */
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> { return this.#routes.handle(req, res); }

  #bypassed(req: IncomingMessage) {
    const given = header(req, BYPASS_HEADER);
    if (!given) return false;
    if (this.#workbenchToken && sameText(given, this.#workbenchToken)) return true;
    // Never allow a client-selected constant to disable authorization, including in no-login mode.
    return false;
  }
}
