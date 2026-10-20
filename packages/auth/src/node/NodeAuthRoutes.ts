// The node:http adapter (the MDE runtime's server; any plain Node server): it authenticates a
// request, and answers the /auth routes through AuthEndpoints. An Express-style request whose body
// is already parsed (`req.body`) is read as is.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Auth } from "../Auth.ts";
import type { Principal } from "../Principal.ts";
import type { EndpointResult } from "../types.ts";
import { AuthError } from "../AuthError.ts";

type Body = Record<string, unknown>;
const MAX_BODY_BYTES = 64 * 1024;

export class NodeAuthRoutes {
  readonly #auth: Auth;

  constructor(auth: Auth) {
    this.#auth = auth;
  }

  authenticate(req: IncomingMessage): Promise<Principal | null> {
    return this.#auth.authenticate({ headers: req.headers });
  }

  /** Answers the request when it is an /auth route (true); otherwise leaves it (false). */
  async handle(req: IncomingMessage, res: ServerResponse, principal?: Principal | null): Promise<boolean> {
    const path = new URL(req.url || "/", "http://localhost").pathname;
    if (!this.#auth.endpoints.serves(path)) return false;
    try {
      const caller = principal === undefined ? await this.authenticate(req) : principal;
      const method = req.method || "GET";
      const body = method === "POST" || method === "PATCH" ? await this.#body(req) : {};
      this.#send(res, await this.#auth.endpoints.handle(method, path, caller, body));
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      this.#send(res, { status: error.status, body: { code: error.code, message: error.message, error: error.message } });
    }
    return true;
  }

  #send(res: ServerResponse, { status, body, setCookie }: EndpointResult) {
    res.statusCode = status;
    res.setHeader("cache-control", "no-store");
    if (setCookie) res.setHeader("set-cookie", setCookie);
    if (status === 204 || body === undefined) { res.end(); return; }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  }

  #body(req: IncomingMessage): Promise<Body> {
    const parsed = (req as IncomingMessage & { body?: unknown }).body;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return Promise.resolve(parsed as Body);
    // JSON only: another site's form (or a text/plain fetch) can post without a CORS preflight, so
    // a body that is not declared JSON is not read.
    const hasBody = Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (hasBody && !/^application\/([\w.+-]*\+)?json\b/i.test(String(req.headers["content-type"] ?? ""))) {
      req.resume();
      return Promise.reject(new AuthError(415, "invalid-input", "Send the request body as JSON (Content-Type: application/json)."));
    }
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0, failed = false;
      req.on("data", (chunk: Buffer) => {
        if (failed) return;
        size += chunk.length;
        if (size > MAX_BODY_BYTES) { failed = true; req.resume(); reject(AuthError.invalid("The request body is too large.")); return; }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (failed) return;
        const raw = Buffer.concat(chunks).toString("utf8");
        try {
          const value: unknown = raw ? JSON.parse(raw) : {};
          if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
          resolve(value as Body);
        } catch { reject(AuthError.invalid("The request body is not a JSON object.")); }
      });
      req.on("error", () => { if (!failed) { failed = true; reject(AuthError.invalid("The request body could not be read.")); } });
    });
  }
}
