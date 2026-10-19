// Who is calling, from a request: the one seam an application replaces (sessions, an identity
// provider, an API key) without changing anything after it, since everything after it sees only the
// principal. Null: no one is logged in (the host answers 401 where a login is needed).
import type { AuthRequest } from "./types.ts";
import type { Principal } from "./Principal.ts";

export interface Authenticator {
  authenticate(request: AuthRequest): Promise<Principal | null>;
}
