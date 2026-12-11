// The NestJS module: `HelpModule.forRoot({ project })` in the application's root module serves the
// help's routes (/help/route, /help/page/<id>, /help/files/<file>) as middleware, through the
// same HelpRoutes the MDE runtime uses, so a NestJS application and a prototype answer alike.
// Who is calling: the application's @omnibuilder/auth (`auth`), which authenticates the request itself
// (middleware runs before Nest's guards); else `callerOf(req)`; else no one.
// No decorators here (the package's code runs with its types stripped), so the module is made by
// `forRoot`, as a dynamic module.
import { RequestMethod, type DynamicModule, type MiddlewareConsumer, type NestModule } from "@nestjs/common";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Caller, DesignParts, Grants } from "../types.ts";
import { HelpService } from "../HelpService.ts";
import { HelpRoutes } from "../node/HelpRoutes.ts";

/** The provider token of the application's HelpService. */
export const HELP = "MDE_HELP";

export type HelpModuleOptions = {
  /** The project folder: its specs/design/ and app/docs/user-guide.md. */
  project: string;
  specs?: string; app?: string;
  /** The design's parts, when the application has them already; else read from specs/design/. */
  parts?: DesignParts;
  /** Who may run an operation; else the project's authorization.json. */
  grants?: Grants;
  /** The application's Auth (@omnibuilder/auth), to say who is calling. */
  auth?: { authenticate(request: { headers: IncomingMessage["headers"] }): Promise<{ roles?: string[] } | null> };
  /** Who is calling, when it is not `auth`'s to say. */
  callerOf?: (req: IncomingMessage) => Caller | Promise<Caller>;
};

/** The principal a guard or middleware already put on the request (`req.principal`), else no one. */
const principalOnRequest = (req: IncomingMessage): Caller => {
  const principal = (req as IncomingMessage & { principal?: { roles?: string[] } | null }).principal;
  return principal ? { roles: principal.roles ?? [] } : null;
};

export class HelpModule {
  static forRoot({ project, specs, app, parts, grants, auth, callerOf }: HelpModuleOptions): DynamicModule {
    callerOf ??= auth ? async (req) => { const p = await auth.authenticate({ headers: req.headers }); return p ? { roles: p.roles ?? [] } : null; } : principalOnRequest;
    const help = HelpService.forProject(project, { specs, app, parts, grants });
    const routes = new HelpRoutes(help, { docsDir: HelpService.docsDir(project, app), callerOf });
    const serveHelp = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
      routes.handle(req, res).then((handled) => { if (!handled) next(); }, next);
    };
    class ConfiguredHelpModule extends HelpModule implements NestModule {
      configure(consumer: MiddlewareConsumer) {
        consumer.apply(serveHelp).forRoutes({ path: "*", method: RequestMethod.GET });
      }
    }
    return { module: ConfiguredHelpModule, global: true, providers: [{ provide: HELP, useValue: help }], exports: [HELP] };
  }
}
