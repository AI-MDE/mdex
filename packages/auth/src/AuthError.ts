// A refusal: the HTTP status it means and its fixed code (the standard-errors Feature). An adapter
// answers it as is; the MDE runtime turns it into its own RuntimeError by the same status and code.
// Anything else thrown is a fault.

export class AuthError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }

  /** The request or the data it carries is not acceptable. */
  static invalid(message: string) { return new AuthError(400, "invalid-input", message); }
  /** Not logged in, or the credentials or session do not hold. */
  static unauthenticated(message = "Log in to continue.") { return new AuthError(401, "unauthenticated", message); }
  /** Logged in, but not allowed. */
  static forbidden(message: string) { return new AuthError(403, "forbidden", message); }
  static notFound(message: string) { return new AuthError(404, "not-found", message); }
  static conflict(message: string) { return new AuthError(409, "conflict", message); }
  static tooMany(message: string) { return new AuthError(429, "too-many-attempts", message); }
}
