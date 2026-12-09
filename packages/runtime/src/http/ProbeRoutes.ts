// What the acceptance probe needs from a running application (mde method/architecture/formats.md,
// "The probe"; mde specs/architecture/framework-first.md, step 5), served by the runtime for every
// application, so none writes it:
//
//   GET  /api/__mde/operations  -> [{ entity, operation, method, path }]  every operation of the model,
//                                  the route that runs it; `{id}` in a path is a record's id; paths are
//                                  relative to /api
//   POST /api/__mde/session { role } -> { token }  a session for a user holding the role: development
//                                  only (AUTH_BYPASS on, as the login bypass), with local logins
//
// Neither decides anything: the operations are the model's, and the session is the login bypass's.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { EntityMap } from "../meta/model-types.ts";
import type { RuntimeAuth } from "../auth/RuntimeAuth.ts";

export type OperationRoute = { entity: string; operation: string; method: string; path: string };

export class ProbeRoutes {
  readonly #entities: EntityMap;
  readonly #auth: RuntimeAuth;

  constructor({ entities, auth }: { entities: EntityMap; auth: RuntimeAuth }) {
    this.#entities = entities;
    this.#auth = auth;
  }

  /** Every operation of the model, and the route that runs it. */
  operations(): OperationRoute[] {
    const routes: OperationRoute[] = [];
    for (const [entity, def] of this.#entities) {
      const at = `/${encodeURIComponent(entity)}`;
      for (const [operation, op] of Object.entries(def.operations || {})) {
        const action = (op as { action?: string }).action;
        if (action === "list") continue; // the read's own route is its record's
        if (action === "get") routes.push({ entity, operation: "read", method: "GET", path: `${at}/{id}` });
        else if (action === "create") routes.push({ entity, operation, method: "POST", path: at });
        else if (action === "update") routes.push({ entity, operation, method: "PATCH", path: `${at}/{id}` });
        else if (action === "delete") routes.push({ entity, operation, method: "DELETE", path: `${at}/{id}` });
        else routes.push({ entity, operation, method: "POST", path: `${at}/${encodeURIComponent(operation)}` });
      }
    }
    return routes;
  }

  /** Answers the request when it is one of the probe's; false otherwise. */
  async handle(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/__mde/operations" && req.method === "GET") { this.#send(res, 200, this.operations()); return true; }
    if (pathname === "/api/__mde/session" && req.method === "POST") { await this.#session(req, res); return true; }
    return false;
  }

  async #session(req: IncomingMessage, res: ServerResponse) {
    const auth = this.#auth.auth;
    if (!auth.settings.local || !auth.login) return this.#send(res, 409, { code: "conflict", message: "No logins (AUTH_MODE=none): a caller names its role in the x-role header." });
    if (!auth.settings.bypass) return this.#send(res, 403, { code: "forbidden", message: "Sessions for the probe are for development only (AUTH_BYPASS)." });
    let role = "";
    try { role = String((JSON.parse(await this.#body(req) || "{}") as { role?: unknown }).role ?? "").trim(); } catch { /* an empty role below */ }
    if (!role) return this.#send(res, 400, { code: "invalid-input", message: "Name the role: { \"role\": \"...\" }." });
    const user = (await auth.users.list()).find((u) => u.canLogIn && u.roles.includes(role));
    if (!user) return this.#send(res, 404, { code: "not-found", message: `No user who may log in holds the role ${role}.` });
    const { session } = await auth.login.loginAs(user.id);
    this.#send(res, 200, { token: session.token, user: user.email, role });
  }

  #body(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      let text = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => { text += chunk; if (text.length > 64 * 1024) reject(new Error("too large")); });
      req.on("end", () => resolve(text));
      req.on("error", reject);
    });
  }

  #send(res: ServerResponse, status: number, value: unknown) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(value));
  }
}
