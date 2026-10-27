// The application's pages, on the runtime's own port (docs/start-without-building.md): one process,
// one origin, so the pages call `/api` with no runtime address to look up and no cross-origin
// requests. The pages are the application's frontend, `app/frontend/` (its index.html and its own
// Vite configuration).
//
//   development   Vite runs inside the runtime, as middleware: it transforms the pages as they are
//                 asked for and hot-reloads them, over the runtime's own server. Nothing is built.
//   production    the built pages (Vite's outDir, `app/frontend/dist/`), with the single-page
//                 fallback to index.html; built first when missing or older than their sources.
//
// Vite is the application's, loaded from the frontend's own node_modules: the runtime does not
// depend on it, and an application with no frontend serves its API alone.
import fs from "node:fs";
import path from "node:path";
import type http from "node:http";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { Logger } from "../services/Logger.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".map": "application/json", ".txt": "text/plain; charset=utf-8",
};
/** The newest file under a folder (its sources), to know whether the built pages are older. */
function newest(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let latest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const p = path.join(dir, entry.name);
    latest = Math.max(latest, entry.isDirectory() ? newest(p) : fs.statSync(p).mtimeMs);
  }
  return latest;
}

type Vite = { middlewares: (req: http.IncomingMessage, res: http.ServerResponse, next: (error?: unknown) => void) => void; close(): Promise<void>; config: { base: string } };

export class PageServer {
  readonly frontendDir: string;
  readonly production: boolean;
  readonly #log?: Logger;
  #base = "/";
  #outDir = "";
  #vite: Vite | null = null;
  #ready: Promise<void> | null = null;

  constructor({ frontendDir, production, log }: { frontendDir: string; production: boolean; log?: Logger }) {
    this.frontendDir = frontendDir;
    this.production = production;
    this.#log = log;
  }

  /** The application's pages, when it has a frontend (`app/frontend/index.html`) and serving them is not turned off. */
  static forApp(appDir: string, { serve = true, production = false, log }: { serve?: boolean; production?: boolean; log?: Logger } = {}): PageServer | null {
    const frontendDir = path.join(appDir, "frontend");
    if (!serve || !fs.existsSync(path.join(frontendDir, "index.html"))) return null;
    return new PageServer({ frontendDir, production, log });
  }

  /** Where the pages are, as their Vite configuration says (`base`): requests under it are theirs. */
  get base(): string { return this.#base; }

  /** Starts Vite on the runtime's server (development), or finds the built pages, building them if needed (production). */
  start(server: http.Server): Promise<void> {
    return this.#ready ??= this.production ? this.#startBuilt() : this.#startDevelopment(server);
  }

  /** Whether a path is the pages' (under their base; everything, when the base is `/`). */
  owns(pathname: string): boolean {
    return this.#base === "/" || pathname === this.#base.replace(/\/$/, "") || pathname.startsWith(this.#base);
  }

  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    await this.#ready;
    if (this.#vite) {
      await new Promise<void>((resolve) => this.#vite!.middlewares(req, res, (error) => {
        if (!res.headersSent) { res.statusCode = error ? 500 : 404; res.end(error ? "Page error" : "Not found"); }
        resolve();
      }));
      return;
    }
    this.#sendBuilt(req, res);
  }

  async close(): Promise<void> {
    if (this.#vite) await this.#vite.close();
  }

  /** Vite, as the frontend has it installed. */
  async #loadVite(): Promise<Record<string, any>> {
    const require = createRequire(path.join(this.frontendDir, "index.html"));
    let manifest: string;
    try { manifest = require.resolve("vite/package.json"); }
    catch { throw new Error(`The pages in ${this.frontendDir} need Vite, installed in the application (npm install in its app/ folder)`); }
    const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
    const entry = pkg.exports?.["."]?.import ?? pkg.exports?.["."]?.default ?? pkg.module ?? pkg.main;
    const file = typeof entry === "string" ? entry : entry?.default;
    return import(pathToFileURL(path.join(path.dirname(manifest), file)).href);
  }

  async #startDevelopment(server: http.Server) {
    const vite = await this.#loadVite();
    this.#vite = await vite.createServer({
      root: this.frontendDir, appType: "spa", logLevel: "warn",
      // Over the runtime's own server: the pages, their modules and hot reload on its one port.
      server: { middlewareMode: true, hmr: { server } },
    }) as Vite;
    this.#base = this.#vite.config.base || "/";
    this.#log?.info(`pages: ${this.frontendDir}, through Vite (development), at ${this.#base}`);
  }

  async #startBuilt() {
    const vite = await this.#loadVite().catch(() => null);
    const resolved = vite ? await vite.resolveConfig({ root: this.frontendDir }, "build", "production") : null;
    this.#base = resolved?.base || "/";
    this.#outDir = resolved ? path.resolve(this.frontendDir, resolved.build.outDir) : path.join(this.frontendDir, "dist");
    const built = path.join(this.#outDir, "index.html");
    const stale = !fs.existsSync(built) || fs.statSync(built).mtimeMs < newest(this.frontendDir);
    if (stale) {
      if (!vite) throw new Error(`The pages in ${this.frontendDir} are not built, and Vite is not installed to build them`);
      this.#log?.info(`pages: building ${this.frontendDir} (missing or older than their sources)`);
      await vite.build({ root: this.frontendDir, logLevel: "warn" });
    }
    this.#log?.info(`pages: ${this.#outDir}, built, at ${this.#base}`);
  }

  /** A built file under the base, else index.html (the pages route in the browser); nothing outside the build. */
  #sendBuilt(req: http.IncomingMessage, res: http.ServerResponse) {
    const pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
    const rel = pathname.startsWith(this.#base) ? pathname.slice(this.#base.length) : "";
    let file = path.resolve(this.#outDir, rel || "index.html");
    if (!file.startsWith(this.#outDir + path.sep) && file !== this.#outDir) { res.statusCode = 404; res.end("Not found"); return; }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(this.#outDir, "index.html");
    const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    res.statusCode = 200;
    res.setHeader("content-type", type);
    res.setHeader("x-content-type-options", "nosniff");
    // The entry page is read fresh; hashed assets may be cached.
    res.setHeader("cache-control", file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable");
    fs.createReadStream(file).pipe(res);
  }
}
