// Online help on the MDE runtime (docs/online-help.md): @omnibuilder/help's routes (/help/route,
// /help/page/<id>, /help/files/<file>), from the model the runtime has loaded (its pages, entities
// and rules, so the design is not read twice), the engine's grants (who may run each action), and
// the guide at app/docs/user-guide.md.
import type { IncomingMessage, ServerResponse } from "node:http";
import { HelpService, PageCatalog, UserGuide, MarkdownRenderer, HELP_FILES, type Caller as HelpCaller, type DesignParts } from "@omnibuilder/help";
import { HelpRoutes } from "@omnibuilder/help/node";
import path from "node:path";
import type { Engine } from "../engine/Engine.ts";
import type { Caller } from "../engine/Caller.ts";
import type { LoadedApplication } from "../meta/load.ts";

export class RuntimeHelp {
  readonly service: HelpService;
  readonly #routes: HelpRoutes;

  constructor({ model, engine, appDir, callerOf }: { model: LoadedApplication; engine: Engine; appDir: string; callerOf: (req: IncomingMessage) => Promise<Caller | null> }) {
    const docs = path.join(appDir, "docs");
    this.service = new HelpService({
      catalog: new PageCatalog(RuntimeHelp.partsOf(model)),
      guide: new UserGuide(path.join(docs, "user-guide.md"), new MarkdownRenderer((url) => (/^[a-z]+:|^\//i.test(url) ? url : HELP_FILES + url.replace(/^\.\//, "")))),
      // The engine's own Authorizer: the grants, as a request for that operation would meet them.
      grants: (caller, entity, operation) => !!caller && (caller.all || engine.allowsAs({ principal: { id: "help", name: "help", roles: caller.roles } }, entity, operation)),
    });
    this.#routes = new HelpRoutes(this.service, {
      docsDir: docs,
      callerOf: async (req): Promise<HelpCaller> => {
        const caller = await callerOf(req);
        return caller ? { roles: caller.principal?.roles ?? [], all: !!caller.bypass } : null;
      },
    });
  }

  /** Answers the request when it is a help route. */
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> { return this.#routes.handle(req, res); }

  /** The design's pages, entities (each as designed) and rules, as the model holds them. */
  static partsOf(model: LoadedApplication): DesignParts {
    return {
      pages: new Map([...model.pages].map(([id, p]) => [id, p as Record<string, unknown>])),
      entities: new Map([...model.entities].map(([name, e]) => [name, (e.design as Record<string, unknown>) ?? {}])),
      rules: new Map([...model.rules].map(([id, r]) => [id, r as unknown as Record<string, unknown>])),
    };
  }
}
