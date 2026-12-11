// The runtime's settings for one project: its own .env, over the process's environment. Each project
// chooses its own store (MDE_PERSISTENCE, and for PostgreSQL DATABASE_URL or the DB_* settings), so
// one server can serve a project on JSON and another on its database.
import fs from "node:fs";
import path from "node:path";

export const RUNTIME_SETTINGS = ["MDE_PERSISTENCE", "DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "MDE_RUNTIME_PORT", "MDE_RUNTIME_URL", "MODEL_ERROR", "MDE_LOG_LEVEL", "HOST",
  "AUTH_MODE", "AUTH_SECRET", "AUTH_SESSION_HOURS", "AUTH_BYPASS", "AUTH_DEV_PASSWORD", "AUTH_ADMIN_ROLE", "AUTH_COOKIE_SECURE", "NODE_ENV"];

/** A .env file's settings (`NAME=value`, quotes removed); none when there is no file. */
export function readEnvFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

/** The runtime's settings for the project in `projectDir`. */
export function runtimeEnvironmentOf(projectDir: string): Record<string, string | undefined> {
  const own = readEnvFile(path.join(projectDir, ".env"));
  return Object.fromEntries(RUNTIME_SETTINGS.map((key) => [key, own[key] ?? process.env[key]]));
}
