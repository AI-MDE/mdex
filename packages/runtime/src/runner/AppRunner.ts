// The App Runner: one way to run every application on the runtime (mde specs/architecture/framework-first.md,
// step 4), so no application writes its own start script. The application is one process on one port
// (its entry, `app/backend/app.ts`, which calls Application.main): its API, its routes and its pages.
//
//   start     stops what a previous start left running, waits for the port, starts the application
//             in the background, and waits until it is healthy (its /health names this project)
//   status    whether it runs, and is healthy: { status: running | stopped | unhealthy, pid, url }
//   stop      stops the process a start recorded, only if its command line is still that start's; with no record
//             (a crash, the logs deleted), the process listening on the application's port, only if its command
//             line runs this application's entry
//   restart   stop, then start
//   build     the pages for production (Vite, when the application has app/frontend/)
//   test      the application's tests (app/tests/), against the application already running: it starts nothing
//             (the Method's mde:test role); their results also in $MDE_RESULTS_DIR (JUnit XML), when it is set
//   verify    the application started when it isn't running, then its tests
//
// What a start recorded is in app/logs/run.json; the process's output in app/logs/app.log.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { Config } from "../app/Config.ts";

export type RunStatus = { status: "running" | "stopped" | "unhealthy"; pid?: number; url: string; project: string; detail?: string };

export class AppRunner {
  readonly project: string;
  readonly entry: string;
  readonly #log: (line: string) => void;

  constructor(project: string, { entry, log = (line: string) => console.log(line) }: { entry?: string; log?: (line: string) => void } = {}) {
    this.project = path.resolve(project);
    this.entry = path.resolve(this.project, entry ?? path.join("app", "backend", "app.ts"));
    this.#log = log;
  }

  /** The application's settings, its .env read each time: a port changed while a Workbench holds this runner is the one used. */
  get #config(): Config { return new Config(this.project); }
  get url(): string { return `http://${this.#config.host}:${this.#config.port}`; }
  get #runFile(): string { return path.join(this.project, "app", "logs", "run.json"); }
  get #outputFile(): string { return path.join(this.project, "app", "logs", "app.log"); }

  async start(): Promise<RunStatus> {
    if (!fs.existsSync(this.entry)) throw new Error(`No application entry at ${path.relative(this.project, this.entry)}: it is where the application's class calls Application.main.`);
    await this.stop();
    await this.#portFree();
    fs.mkdirSync(path.dirname(this.#outputFile), { recursive: true });
    // Where this start's output begins in the log, to quote it when the application doesn't come up.
    const from = fs.existsSync(this.#outputFile) ? fs.statSync(this.#outputFile).size : 0;
    const out = fs.openSync(this.#outputFile, "a");
    const child = spawn(process.execPath, [this.entry], { cwd: this.project, env: process.env, stdio: ["ignore", out, out], detached: true, windowsHide: true });
    await new Promise<void>((resolve, reject) => { child.once("spawn", () => resolve()); child.once("error", reject); });
    child.unref();
    fs.closeSync(out);
    fs.writeFileSync(this.#runFile, JSON.stringify({ pid: child.pid, entry: this.entry, url: this.url, startedAt: new Date().toISOString() }, null, 2) + "\n");
    this.#log(`Starting ${path.basename(this.project)} at ${this.url} (output in app/logs/app.log)`);
    for (let i = 0; i < 120; i++) {
      const s = await this.status();
      if (s.status === "running") { this.#log(`Ready: ${this.url}`); return s; }
      if (!this.#alive(child.pid!)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    await this.stop();
    const said = this.#outputSince(from);
    throw new Error(said ? `The application did not become healthy:\n${said}` : "The application did not become healthy; see app/logs/app.log");
  }

  /** What the application wrote to its log since `offset`, its last lines (its reason for not starting), or none. */
  #outputSince(offset: number): string {
    try {
      const text = fs.readFileSync(this.#outputFile).subarray(offset).toString("utf8").trim();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      return lines.slice(-20).join("\n");
    } catch { return ""; }
  }

  async status(): Promise<RunStatus> {
    const run = this.#recorded() ?? this.#unrecorded();
    const base = { url: this.url, project: this.project };
    if (!run || !this.#alive(run.pid)) return { status: "stopped", ...base };
    try {
      const r = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(2000) });
      const health = await r.json() as { status?: string; project?: string };
      const ours = !!health.project && path.resolve(health.project).toLowerCase() === this.project.toLowerCase();
      if (r.ok && health.status === "healthy" && ours) return { status: "running", pid: run.pid, ...base };
      return { status: "unhealthy", pid: run.pid, ...base, detail: ours ? `health: ${health.status}` : `the port answers for another project (${health.project})` };
    } catch (e) {
      return { status: "unhealthy", pid: run.pid, ...base, detail: (e as Error).message };
    }
  }

  async stop(): Promise<void> {
    const run = this.#recorded() ?? this.#unrecorded();
    if (!run) return;
    if (this.#alive(run.pid)) {
      const command = this.#commandLine(run.pid);
      // Only the process this start recorded: a reused PID belongs to someone else, and is left alone.
      if (command && !command.toLowerCase().includes(path.basename(run.entry).toLowerCase())) throw new Error(`The recorded process ${run.pid} is now another program's; it was left alone.`);
      this.#log(`Stopping ${path.basename(this.project)} (process ${run.pid})`);
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(run.pid), "/T", "/F"], { windowsHide: true });
      else process.kill(run.pid, "SIGTERM");
      for (let i = 0; i < 40 && this.#alive(run.pid); i++) await new Promise((r) => setTimeout(r, 250));
    }
    fs.rmSync(this.#runFile, { force: true });
  }

  async restart(): Promise<RunStatus> {
    await this.stop();
    return this.start();
  }

  /** The pages for production, when the application has them; returns false when it has none. */
  /** The pages built for production. With `capture`, the build's output is kept, and a failure's error says why. */
  build({ capture = false }: { capture?: boolean } = {}): boolean {
    const frontend = path.join(this.project, "app", "frontend");
    if (!fs.existsSync(path.join(frontend, "index.html"))) { this.#log("No pages to build (app/frontend/)."); return false; }
    const result = spawnSync(process.execPath, [this.#bin("vite"), "build", frontend], { cwd: this.project, stdio: capture ? "pipe" : "inherit", encoding: "utf8", windowsHide: true });
    if (result.status !== 0) {
      // the error itself: colours, Vite's banner lines and stack frames left out
      const why = capture ? `${result.stderr ?? ""}\n${result.stdout ?? ""}`.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/).map((l) => l.trim())
        .filter((l) => l && !/^at |^✗ Build failed|^error during build:?$|^vite v/i.test(l) && /error|cannot|could not|failed|not found|unexpected|expected/i.test(l)).slice(0, 3).join("; ") : "";
      throw new Error(`The pages did not build${why ? `: ${why}` : "."}`);
    }
    this.#recordBuild(path.join(frontend, "dist"));
    return true;
  }

  // What was built, where the Method's mde:build role says (evidence/tests/raw/build.json, method/features/server/
  // app-runtime-scripts.md): the pages. The backend is not built: the runtime runs its TypeScript as it is.
  #recordBuild(output: string) {
    const count = (dir: string): number => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0) : 0;
    const file = path.join(this.project, "evidence", "tests", "raw", "build.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ parts: [{ name: "pages", output: path.relative(this.project, output).split(path.sep).join("/"), files: count(output) }] }, null, 2) + "\n");
  }

  /** The application's tests (app/tests/), against the application already running; it starts nothing. True when they pass. */
  test(): boolean {
    const tests = path.join(this.project, "app", "tests");
    if (!fs.existsSync(tests)) { this.#log("No tests (app/tests/)."); return true; }
    const files = fs.readdirSync(tests).filter((f) => /\.test\.(ts|js|mjs)$/.test(f)).map((f) => path.join(tests, f));
    // MDE_RESULTS_DIR (set by mde verify): the results as JUnit XML there too, beside what is printed
    const results = process.env.MDE_RESULTS_DIR;
    if (results) fs.mkdirSync(results, { recursive: true });
    const reporters = results ? ["--test-reporter=spec", "--test-reporter-destination=stdout", "--test-reporter=junit", `--test-reporter-destination=${path.join(results, "app-tests.xml")}`] : [];
    const result = spawnSync(process.execPath, ["--test", "--test-concurrency=1", ...reporters, ...files], { cwd: this.project, stdio: "inherit", env: { ...process.env, MDE_APP_URL: this.url }, windowsHide: true });
    return result.status === 0;
  }

  /** The application's tests (app/tests/), the application running; true when they pass. */
  async verify(): Promise<boolean> {
    const status = await this.status();
    if (status.status !== "running") await this.start();
    return this.test();
  }

  #recorded(): { pid: number; entry: string } | null {
    try { return JSON.parse(fs.readFileSync(this.#runFile, "utf8")); } catch { return null; }
  }

  /**
   * This application running with no record of its start: the process listening on its port, when its command line
   * runs this application's entry (the full path); anything else on the port is left alone.
   */
  #unrecorded(): { pid: number; entry: string } | null {
    const pid = this.#listener();
    if (!pid) return null;
    const command = this.#commandLine(pid).replace(/\\/g, "/").toLowerCase();
    return command.includes(this.entry.replace(/\\/g, "/").toLowerCase()) ? { pid, entry: this.entry } : null;
  }

  /** The process listening on the application's port, if any. */
  #listener(): number | null {
    try {
      const out = process.platform === "win32"
        ? execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Get-NetTCPConnection -LocalPort ${Number(this.#config.port)} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`], { encoding: "utf8", windowsHide: true })
        : execFileSync("lsof", ["-t", "-sTCP:LISTEN", `-iTCP:${Number(this.#config.port)}`], { encoding: "utf8" });
      const pid = Number(out.trim().split(/\s+/)[0]);
      return Number.isInteger(pid) && pid > 0 ? pid : null;
    } catch { return null; }
  }

  #alive(pid: number): boolean {
    try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
  }

  #commandLine(pid: number): string {
    try {
      return process.platform === "win32"
        ? execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(pid)}").CommandLine`], { encoding: "utf8", windowsHide: true }).trim()
        : fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").replace(/\0/g, " ");
    } catch { return ""; }
  }

  async #portFree(): Promise<void> {
    const free = () => new Promise<boolean>((resolve) => {
      const s = net.createServer();
      s.once("error", () => resolve(false));
      s.listen(this.#config.port, this.#config.host, () => s.close(() => resolve(true)));
    });
    for (let i = 0; i < 20; i++) { if (await free()) return; await new Promise((r) => setTimeout(r, 250)); }
    throw new Error(`Port ${this.#config.port} on ${this.#config.host} is taken by another process; it was left alone. Set MDE_RUNTIME_PORT in .env.`);
  }

  #bin(name: string): string {
    for (let at = this.project; ; at = path.dirname(at)) {
      const pkg = path.join(at, "node_modules", name, "package.json");
      if (fs.existsSync(pkg)) {
        const bin = JSON.parse(fs.readFileSync(pkg, "utf8")).bin;
        return path.join(path.dirname(pkg), typeof bin === "string" ? bin : bin[name]);
      }
      if (path.dirname(at) === at) throw new Error(`${name} is not installed (npm install)`);
    }
  }
}
