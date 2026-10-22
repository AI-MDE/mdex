// What the runtime gives a process adapter it installs itself (MDE_PROCESSES): how to reach the
// application's API as the engine's own principal, where the application keeps its data, its
// settings and its log. The adapter needs nothing else of the runtime, and imports none of it but
// these types. An adapter package exports `createProcessEngine(host)`.
import type { ProcessEngine } from "./ProcessEngine.ts";

export type ProcessHost = {
  /** The application's API origin on its own port (`http://127.0.0.1:<port>`), once it listens. */
  apiUrl(): string;
  /** The headers that make a request the engine's own principal (the machine token of this start). */
  headers: Record<string, string>;
  /** The engine's principal: its id and the role the application grants it. */
  principal: { id: string; role: string };
  /** The application's settings (.env over the environment). */
  environment: Record<string, string | undefined>;
  /** Where the application keeps its records: `json` (a file) or `postgres`. */
  persistence: string;
  /** The application's folders: `app`, and the JSON data file (the engine's own file goes beside it). */
  folders: { app: string; dataFile: string };
  /** This process's identity among the application's servers. */
  serverId: string;
  log: { info(m: string): void; warn(m: string): void; error(m: string): void; debug(m: string): void };
};

/** What an adapter package exports. */
export type ProcessAdapterModule = { createProcessEngine(host: ProcessHost): Promise<ProcessEngine> };
