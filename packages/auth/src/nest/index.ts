// @omnibuilder/auth/nest: the NestJS adapter. Needs @nestjs/common and @nestjs/core (optional peer
// dependencies: nothing else in the package imports them).
export { AuthModule, AUTH } from "./AuthModule.ts";
export type { AuthModuleOptions } from "./AuthModule.ts";
export { AuthGuard } from "./AuthGuard.ts";
export type { AuthGuardOptions } from "./AuthGuard.ts";
export { CurrentPrincipal, principalOf } from "./CurrentPrincipal.ts";
