// The NestJS guard: authenticates every request, puts the principal on it (`request.principal`, read
// with @CurrentPrincipal()), and answers 401 when a route needs a login and the request carries
// none. It decides who is calling, not what they may do: the application's access enforcer checks
// the principal's roles against the Authorization. Registered app-wide by AuthModule (APP_GUARD).
import { UnauthorizedException, type CanActivate, type ExecutionContext } from "@nestjs/common";
import type { Auth } from "../Auth.ts";
import type { Principal } from "../Principal.ts";
import { AUTH_PREFIX } from "../AuthEndpoints.ts";

type Request = { headers: Record<string, string | string[] | undefined>; url?: string; originalUrl?: string; principal?: Principal | null };

export type AuthGuardOptions = {
  /** Paths answered without a login, besides /auth (a health check): exact, or ending in `*` for a prefix. */
  publicPaths?: string[];
};

export class AuthGuard implements CanActivate {
  readonly #auth: Auth;
  readonly #publicPaths: string[];

  constructor(auth: Auth, { publicPaths = [] }: AuthGuardOptions = {}) {
    this.#auth = auth;
    this.#publicPaths = [`${AUTH_PREFIX}/*`, ...publicPaths];
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return true;
    const request = context.switchToHttp().getRequest<Request>();
    request.principal = await this.#auth.authenticate({ headers: request.headers });
    if (request.principal || this.isPublic(this.#pathOf(request))) return true;
    throw new UnauthorizedException("Log in to continue.");
  }

  isPublic(path: string) {
    return this.#publicPaths.some((p) => (p.endsWith("*") ? path.startsWith(p.slice(0, -1)) : path === p));
  }

  #pathOf(request: Request) { return new URL(request.originalUrl || request.url || "/", "http://localhost").pathname; }
}
