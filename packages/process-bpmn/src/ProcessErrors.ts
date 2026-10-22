// The adapter's refusals, as the runtime's neutral errors (status and code), so that a route or a
// consumer answers them as it answers the engine's.
import { RuntimeError } from "@ai-mde/runtime";

export const invalidError = (message: string) => new RuntimeError(400, message);
export const notFoundError = (message: string) => new RuntimeError(404, message);
export const conflictError = (message: string) => new RuntimeError(409, message);
