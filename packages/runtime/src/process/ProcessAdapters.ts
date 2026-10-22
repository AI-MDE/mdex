// The process adapter MDE_PROCESSES names: `bpmn` (@ai-mde/process-bpmn), or any package or file
// that exports `createProcessEngine(host)`. Loaded when the application starts, from the runtime's
// own installation first, else from the application's (app/node_modules): the runtime does not
// depend on any adapter.
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { ProcessAdapterModule } from "./ProcessHost.ts";

/** The adapters known by a short name. */
const KNOWN: Record<string, string> = { bpmn: "@ai-mde/process-bpmn" };

export class ProcessAdapters {
  /** The module a setting names: a short name, a package, or a path (relative to the application's folder). */
  static specifier(setting: string): string {
    return KNOWN[setting.trim().toLowerCase()] ?? setting.trim();
  }

  static async load(setting: string, appFolder: string): Promise<ProcessAdapterModule> {
    const specifier = ProcessAdapters.specifier(setting);
    const local = specifier.startsWith(".") || path.isAbsolute(specifier);
    let module: Partial<ProcessAdapterModule>;
    try {
      module = local ? await import(pathToFileURL(path.resolve(appFolder, specifier)).href) : await import(specifier);
    }
    catch (first) {
      if (local) throw first;
      try { module = await import(pathToFileURL(createRequire(path.join(appFolder, "package.json")).resolve(specifier)).href); }
      catch { throw new Error(`MDE_PROCESSES=${setting}: the adapter ${specifier} is not installed (npm install ${specifier}): ${(first as Error).message}`); }
    }
    if (typeof module.createProcessEngine !== "function") throw new Error(`MDE_PROCESSES=${setting}: ${specifier} does not export createProcessEngine(host)`);
    return module as ProcessAdapterModule;
  }
}
