// The NestJS module: `AuthModule.forRoot({ auth })` in the application's root module gives it, app-wide,
//   - the /auth routes (login, logout, me, the users), as middleware through NodeAuthRoutes, so they
//     are the same as on the MDE runtime;
//   - AuthGuard as APP_GUARD: every other route needs a login, unless it is one of `publicPaths`;
//   - the Auth itself, under the AUTH token (`@Inject(AUTH) auth: Auth`), for the services that call
//     `auth.provisioner` when they change an entity applying user-account.
// No decorators here (the package's code runs with its types stripped), so the module is made by
// `forRoot`, as a dynamic module.
import { RequestMethod, type DynamicModule, type MiddlewareConsumer, type NestModule } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Auth } from "../Auth.ts";
import { NodeAuthRoutes } from "../node/NodeAuthRoutes.ts";
import { AuthGuard, type AuthGuardOptions } from "./AuthGuard.ts";

/** The provider token of the application's Auth. */
export const AUTH = "MDE_AUTH";

export type AuthModuleOptions = AuthGuardOptions & { auth: Auth };

export class AuthModule {
  static forRoot({ auth, ...guard }: AuthModuleOptions): DynamicModule {
    const routes = new NodeAuthRoutes(auth);
    const serveAuthRoutes = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
      routes.handle(req, res).then((handled) => { if (!handled) next(); }, next);
    };
    class ConfiguredAuthModule extends AuthModule implements NestModule {
      configure(consumer: MiddlewareConsumer) {
        consumer.apply(serveAuthRoutes).forRoutes({ path: "*", method: RequestMethod.ALL });
      }
    }
    return {
      module: ConfiguredAuthModule,
      global: true,
      providers: [
        { provide: AUTH, useValue: auth },
        { provide: APP_GUARD, useValue: new AuthGuard(auth, guard) },
      ],
      exports: [AUTH],
    };
  }
}
