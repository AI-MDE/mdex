// `@CurrentPrincipal() principal: Principal` in a controller's handler: who is calling, as AuthGuard
// put it on the request (null on a public route with no login).
import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Principal } from "../Principal.ts";

export const principalOf = (context: ExecutionContext): Principal | null =>
  context.switchToHttp().getRequest<{ principal?: Principal | null }>().principal ?? null;

export const CurrentPrincipal = createParamDecorator((_data: unknown, context: ExecutionContext) => principalOf(context));
