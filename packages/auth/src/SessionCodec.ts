// Issues and reads session tokens: `<claims>.<signature>`, the claims (the user, its session
// version, issued, expires) in base64url JSON, signed with HMAC-SHA256 under the application's
// secret. A token is only a claim: the Authenticator still loads the user, so a disabled user or an
// ended session (a raised sessionVersion) is refused at once.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Session, SessionClaims } from "./types.ts";
import type { User } from "./User.ts";

const nowSeconds = () => Math.floor(Date.now() / 1000);

export class SessionCodec {
  readonly #secret: string;
  readonly #lifetimeSeconds: number;

  constructor({ secret, lifetimeSeconds }: { secret: string; lifetimeSeconds: number }) {
    if (!secret) throw new Error("SessionCodec needs a secret");
    this.#secret = secret;
    this.#lifetimeSeconds = lifetimeSeconds;
  }

  get lifetimeSeconds() { return this.#lifetimeSeconds; }

  issue(user: User): Session {
    const iat = nowSeconds();
    const claims: SessionClaims = { sub: user.id, ver: user.sessionVersion, iat, exp: iat + this.#lifetimeSeconds };
    const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    return { token: `${body}.${this.#sign(body)}`, expiresAt: new Date(claims.exp * 1000) };
  }

  /** The token's claims, when its signature holds and it has not expired; otherwise null. */
  read(token: string | undefined): SessionClaims | null {
    if (!token) return null;
    const [body, signature, extra] = token.split(".");
    if (!body || !signature || extra !== undefined) return null;
    const expected = Buffer.from(this.#sign(body)), given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionClaims;
      if (typeof claims.sub !== "string" || typeof claims.exp !== "number" || claims.exp <= nowSeconds()) return null;
      return claims;
    } catch { return null; }
  }

  #sign(body: string) { return createHmac("sha256", this.#secret).update(body).digest("base64url"); }
}
