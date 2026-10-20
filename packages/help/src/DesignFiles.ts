// The design's parts, read from a project's specs (for a server that has not loaded the model, such
// as a NestJS application): each capability's specs/design/capabilities/<capability>/design.json.
import fs from "node:fs";
import path from "node:path";
import type { DesignParts } from "./types.ts";

export class DesignFiles {
  /** The pages, entities and rules of every capability design under `specs`. */
  static read(specs: string): DesignParts {
    const parts: DesignParts = { pages: new Map(), entities: new Map(), rules: new Map() };
    const root = path.join(specs, "design", "capabilities");
    const folders = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
    for (const folder of folders) {
      const file = path.join(root, folder.name, "design.json");
      if (!fs.existsSync(file)) continue;
      const design = JSON.parse(fs.readFileSync(file, "utf8"));
      for (const [id, page] of Object.entries<Record<string, unknown>>(design.pages ?? {})) parts.pages.set(id, { id, capability: folder.name, ...page });
      for (const [name, entity] of Object.entries<Record<string, unknown>>(design.entities ?? {})) parts.entities.set(name, entity);
      for (const [id, rule] of Object.entries<Record<string, unknown>>(design.rules ?? {})) parts.rules.set(id, { id, ...rule });
    }
    return parts;
  }
}
