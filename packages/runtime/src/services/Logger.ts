// The application's logger, as an object: one per component, and for a call the same logger tagged
// with the principal (`ctx.log`). Lines go to the runtime's log (logging.js), with the request's
// correlation id and the level MDE_LOG_LEVEL lets through.
import { logLine } from "./logging.js";
import type { Principal } from "../entity/types.ts";

export type LogSink = (component: string, message: string, level: "error" | "warn" | "info" | "debug") => void;

export class Logger {
  readonly component: string;
  readonly #prefix: string;
  readonly #sink: LogSink;

  constructor(component: string, principal?: Principal, sink: LogSink = logLine) {
    this.component = component;
    this.#sink = sink;
    this.#prefix = principal ? `principal=${principal.id}${principal.roles.length ? `(${principal.roles.join(",")})` : ""} ` : "";
  }

  /** The same log, for another component or principal. */
  for(component: string, principal?: Principal) { return new Logger(component, principal, this.#sink); }

  error(message: string) { this.#sink(this.component, this.#prefix + message, "error"); }
  warn(message: string) { this.#sink(this.component, this.#prefix + message, "warn"); }
  info(message: string) { this.#sink(this.component, this.#prefix + message, "info"); }
  debug(message: string) { this.#sink(this.component, this.#prefix + message, "debug"); }
}
