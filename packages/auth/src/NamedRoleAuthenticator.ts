// The Authenticator of AUTH_MODE=none: the caller names its actor (`x-actor`) and role (`x-role`),
// trusted as sent. For an early prototype's role picker, before there are users; never security.
import type { Authenticator } from "./Authenticator.ts";
import type { AuthRequest } from "./types.ts";
import { Principal } from "./Principal.ts";

const header = (request: AuthRequest, name: string) => {
  const value = request.headers[name];
  return String((Array.isArray(value) ? value[0] : value) ?? "").trim() || undefined;
};

export class NamedRoleAuthenticator implements Authenticator {
  async authenticate(request: AuthRequest): Promise<Principal> {
    return Principal.named(header(request, "x-actor"), header(request, "x-role"));
  }
}
