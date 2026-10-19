// The default Authenticator (AUTH_MODE=local): the session token, from the session cookie or an
// `Authorization: Bearer` header, read and checked; then the user, loaded, so a disabled user, one
// with no role left, or a session ended by a password change is refused at once.
import type { Authenticator } from "./Authenticator.ts";
import type { AuthRequest } from "./types.ts";
import type { UserStore } from "./UserStore.ts";
import type { SessionCodec } from "./SessionCodec.ts";
import type { SessionCookie } from "./SessionCookie.ts";
import { Principal } from "./Principal.ts";

const header = (request: AuthRequest, name: string) => {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
};

export class SessionAuthenticator implements Authenticator {
  readonly #users: UserStore;
  readonly #codec: SessionCodec;
  readonly #cookie: SessionCookie;

  constructor({ users, codec, cookie }: { users: UserStore; codec: SessionCodec; cookie: SessionCookie }) {
    this.#users = users;
    this.#codec = codec;
    this.#cookie = cookie;
  }

  /** The token a request carries: a bearer token first, else the session cookie. */
  tokenOf(request: AuthRequest): string | undefined {
    const bearer = /^Bearer\s+(\S+)$/i.exec(header(request, "authorization") ?? "");
    return bearer?.[1] ?? this.#cookie.read(request.headers.cookie);
  }

  async authenticate(request: AuthRequest): Promise<Principal | null> {
    const claims = this.#codec.read(this.tokenOf(request));
    if (!claims) return null;
    const user = await this.#users.get(claims.sub);
    if (!user || user.sessionVersion !== claims.ver || !user.canLogIn) return null;
    return Principal.ofUser(user);
  }
}
