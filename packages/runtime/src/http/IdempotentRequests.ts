// `Idempotency-Key` (docs/roadmap.md): a change (POST, PATCH, DELETE) sent again with the same key,
// by the same caller, to the same path, gets the first answer, not a second change. The answer is
// kept in the application's store (documents `mde_idempotency`), so a repeat after a restart is
// answered too; a repeat while the first is still running waits for it. A key is kept for a day.
// Only answers that are not faults (below 500) are kept: a fault may be tried again.
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Store } from "../store/Store.ts";

const COLLECTION = "mde_idempotency";
const KEEP_MS = 24 * 60 * 60 * 1000;
const CHANGES = new Set(["POST", "PATCH", "DELETE"]);

type Kept = { status: number; body: string; contentType: string; at: string; method: string; path: string };

export class IdempotentRequests {
  readonly #store: Store;
  readonly #running = new Map<string, Promise<void>>();

  constructor(store: Store) { this.#store = store; }

  /** The key of a request that has one: hashed with its caller, method and path; none for a read or a request without one. */
  static keyOf(req: IncomingMessage, callerId: string | undefined): string | null {
    const given = String(req.headers["idempotency-key"] ?? "").trim();
    if (!given || !CHANGES.has(String(req.method)) || !callerId) return null;
    const path = String(req.url ?? "").split("?")[0];
    return createHash("sha256").update(`${callerId}\n${req.method}\n${path}\n${given}`).digest("hex");
  }

  /** Answers a repeat from what was kept; otherwise runs `work`, and keeps its answer. */
  async run(key: string, req: IncomingMessage, res: ServerResponse, work: () => Promise<void>): Promise<void> {
    const running = this.#running.get(key);
    if (running) await running.catch(() => undefined);
    const kept = await this.#kept(key);
    if (kept) return this.#replay(res, kept);
    const captured: { body?: string } = {};
    const end = res.end.bind(res);
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk !== undefined && typeof chunk !== "function") captured.body = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      return (end as (...a: unknown[]) => ServerResponse)(chunk, ...rest);
    }) as typeof res.end;
    const done = (async () => {
      await work();
      if (res.statusCode < 500) {
        const record: Kept = { status: res.statusCode, body: captured.body ?? "", contentType: String(res.getHeader("content-type") ?? ""), at: new Date().toISOString(), method: String(req.method), path: String(req.url ?? "").split("?")[0] };
        await this.#store.transaction(async () => { await this.#store.putDocument(COLLECTION, key, record); });
      }
    })();
    this.#running.set(key, done);
    try { await done; }
    finally { this.#running.delete(key); }
  }

  async #kept(key: string): Promise<Kept | undefined> {
    const kept = (await this.#store.document(COLLECTION, key)) as Kept | undefined;
    if (!kept || Date.now() - Date.parse(kept.at) > KEEP_MS) return undefined;
    return kept;
  }

  #replay(res: ServerResponse, kept: Kept) {
    res.statusCode = kept.status;
    if (kept.contentType) res.setHeader("content-type", kept.contentType);
    res.setHeader("idempotent-replayed", "true");
    res.end(kept.body || undefined);
  }
}
