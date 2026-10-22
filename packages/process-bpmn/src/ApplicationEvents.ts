// The business events the application declares as reported (`source: external`): the names a throw
// event uses to tell the application something. Read from the application once, when first needed;
// `refresh()` reads again (after a redeploy). A throw named after none of them is the engine's own,
// between processes.
import type { ApplicationApi, ApplicationEventType } from "./ApplicationApi.ts";

export class ApplicationEvents {
  readonly #api: ApplicationApi;
  #types: Promise<Map<string, ApplicationEventType>> | null = null;

  constructor(api: ApplicationApi) { this.#api = api; }

  /** The reported event a throw's name is, or undefined: then the throw is the engine's own. */
  async of(name: string): Promise<ApplicationEventType | undefined> {
    return (await this.#all()).get(name);
  }

  refresh() { this.#types = null; }

  #all(): Promise<Map<string, ApplicationEventType>> {
    this.#types ??= (async () => {
      const types = this.#api.eventTypes ? await this.#api.eventTypes() : [];
      return new Map(types.filter((t) => t.source === "external").map((t) => [t.id, t]));
    })().catch((error) => { this.#types = null; throw error; });
    return this.#types;
  }
}
