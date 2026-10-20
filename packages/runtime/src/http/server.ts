// Runtime import boundary: the runtime's own server. It runs one application, on a port of its own,
// with no Workbench: the project's Application (its app/backend/app.ts's subclass, or a plain one
// with the module's Entity Classes) builds the components and serves the HTTP API. The Workbench is
// a client like any other.
//
//   startRuntime({ project, port, host })   `mde runtime [project] --port <n>`
//
// Its log is the application's app/logs/runtime.log. Settings, folders, authentication and the
// browser rules are the Application's (src/app/), read from the project's .env.
import type { Server } from "node:http";
import { Application } from "../app/Application.ts";

export async function startRuntime({ project, port, host, methodDir }: { project: string; port?: number; host?: string; methodDir?: string }): Promise<{ server: Server; stop: () => Promise<void>; app: Application }> {
  const app = await Application.forProject(project, { port, host, methodDir });
  await app.start();
  const stop = () => app.stop();
  process.once("SIGINT", () => { void stop().then(() => process.exit(0)); });
  process.once("SIGTERM", () => { void stop().then(() => process.exit(0)); });
  return { server: app.api.server, stop, app };
}
