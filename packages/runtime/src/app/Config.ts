// The application's settings, read once and checked once (docs/runtime-application-architecture.md
// §16): the project's folders (its mde.json, and where a Workbench that starts it keeps the files),
// and its .env over the process's environment. A setting the runtime does not know is the
// application's own, read by name (`config.get("PAYROLL_URL")`).
import fs from "node:fs";
import path from "node:path";
import { readEnvFile } from "../services/environment.ts";
import { persistenceMode } from "../store/index.ts";
import { BlockedPorts } from "./BlockedPorts.ts";
import { OnModelError } from "../meta/ModelError.ts";

const LEVELS = ["error", "warn", "info", "debug"];

/** Where the application's files are. */
export type Folders = {
  specs: string; app: string; dataFile: string; seedFile: string; logFile: string;
  entityDirs?: string[]; useCaseDirs?: string[];
};

export class Config {
  readonly project: string;
  readonly folders: Folders;
  readonly methodDir?: string;
  readonly persistence: "json" | "postgres";
  readonly logLevel: string;
  readonly port: number;
  readonly host: string;
  /** What a fault in the design does at start (MODEL_ERROR: leave-out or stop): leave-out, but in production
   *  (NODE_ENV=production), where it is stop. */
  readonly onModelError: OnModelError;
  /** Browser origins allowed besides the local ones (MDE_RUNTIME_ORIGINS); `*` allows any. */
  readonly origins: string[];
  readonly #own: Record<string, string>;
  readonly #env: Record<string, string | undefined>;

  /**
   * The settings of the application in `project`. `port` and `host` given by the caller (the command
   * line) win over the .env's; `env` is the process environment (a test passes its own).
   */
  constructor(project: string, { port, host, methodDir, env = process.env }: { port?: number; host?: string; methodDir?: string; env?: Record<string, string | undefined> } = {}) {
    this.project = path.resolve(project);
    this.methodDir = methodDir;
    this.#own = readEnvFile(path.join(this.project, ".env"));
    this.#env = env;
    this.folders = Config.#foldersOf(this.project, this.get("MDE_RUNTIME_PATHS"));
    this.persistence = persistenceMode({ MDE_PERSISTENCE: this.get("MDE_PERSISTENCE") });
    const level = (this.get("MDE_LOG_LEVEL") || "info").trim().toLowerCase();
    if (!LEVELS.includes(level)) throw new Error(`MDE_LOG_LEVEL must be ${LEVELS.join(", ")} (not "${this.get("MDE_LOG_LEVEL")}")`);
    this.logLevel = level;
    this.port = port ?? this.number("MDE_RUNTIME_PORT", 3092);
    const blocked = BlockedPorts.problem(this.port);
    if (blocked) throw new Error(blocked);
    this.host = host ?? (this.get("HOST") || "127.0.0.1");
    const onError = (this.get("MODEL_ERROR") || (this.get("NODE_ENV") === "production" ? OnModelError.Stop : OnModelError.LeaveOut)).trim().toLowerCase();
    if (!Object.values<string>(OnModelError).includes(onError)) throw new Error(`MODEL_ERROR must be ${Object.values(OnModelError).join(" or ")} (not "${this.get("MODEL_ERROR")}")`);
    this.onModelError = onError as OnModelError;
    this.origins = (this.get("MDE_RUNTIME_ORIGINS") || "").split(",").map((o) => o.trim()).filter(Boolean);
  }

  /** A setting: the project's .env first, then the process's environment. */
  get(name: string): string | undefined { return this.#own[name] ?? this.#env[name]; }

  number(name: string, fallback: number): number {
    const value = this.get(name);
    if (value === undefined || value === "") return fallback;
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error(`${name} must be a number (not "${value}")`);
    return n;
  }

  flag(name: string): boolean { return ["1", "true", "yes", "on"].includes(String(this.get(name) ?? "").trim().toLowerCase()); }

  /** Every setting, as a plain object: the .env over the environment (for a component that reads several, like the store's or authentication's). */
  get environment(): Record<string, string | undefined> { return { ...this.#env, ...this.#own }; }

  /**
   * The folders, from mde.json (specs, app). A Workbench that starts the runtime passes where it keeps
   * the data, seed and log files (MDE_RUNTIME_PATHS, JSON), which win.
   */
  static #foldersOf(project: string, given?: string): Folders {
    const manifestFile = path.join(project, "mde.json");
    const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8")) : {};
    const specs = path.resolve(project, manifest.specs || "specs");
    const app = path.resolve(project, manifest.app || "app");
    let paths: Partial<Folders> = {};
    if (given) {
      try { paths = JSON.parse(given); } catch { throw new Error("MDE_RUNTIME_PATHS is not JSON"); }
    }
    return {
      specs, app,
      dataFile: paths.dataFile || path.join(app, "data", "data.json"),
      seedFile: paths.seedFile || path.join(app, "data", "seed.json"),
      logFile: paths.logFile || path.join(app, "logs", "runtime.log"),
      entityDirs: paths.entityDirs || undefined,
      useCaseDirs: paths.useCaseDirs || undefined,
    };
  }
}
