// The session cookie: read from a request's Cookie header, written as a Set-Cookie value. HttpOnly
// (no page script reads it), SameSite=Lax (another site's form cannot send it), Secure when the
// application is served over HTTPS, Path=/.
import type { Session } from "./types.ts";

export class SessionCookie {
  readonly name: string;
  readonly secure: boolean;

  constructor({ name = "mde_session", secure = false }: { name?: string; secure?: boolean } = {}) {
    this.name = name;
    this.secure = secure;
  }

  read(header: string | string[] | undefined): string | undefined {
    const raw = Array.isArray(header) ? header.join("; ") : header;
    if (!raw) return undefined;
    for (const part of raw.split(";")) {
      const at = part.indexOf("=");
      if (at < 0 || part.slice(0, at).trim() !== this.name) continue;
      try { return decodeURIComponent(part.slice(at + 1).trim()); } catch { return undefined; }
    }
    return undefined;
  }

  set(session: Session): string {
    const maxAge = Math.max(0, Math.floor((session.expiresAt.getTime() - Date.now()) / 1000));
    return this.#cookie(encodeURIComponent(session.token), `Max-Age=${maxAge}`);
  }

  clear(): string { return this.#cookie("", "Max-Age=0"); }

  #cookie(value: string, age: string) {
    return [`${this.name}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", age, ...(this.secure ? ["Secure"] : [])].join("; ");
  }
}
