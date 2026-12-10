// What the Share component offers an application (mde specs/design/framework/share-component.md, "When it's on"):
// each of its Features is on by default on the MDE runtime stacks, and the application turns one off in its design
// catalog (specs/design/catalog.json: `"features": { "messaging": { "enabled": false } }`). Notes, messages and shares
// need logins: with AUTH_MODE=none the runtime offers none of them (the pages keep a person's notes in the browser).
import fs from "node:fs";
import path from "node:path";
import { modelFolder } from "../meta/model.ts";
import { ShareFeature, type ShareFeatureId } from "./ShareFeature.ts";

type CatalogEntry = { enabled?: boolean; parameters?: Record<string, unknown> };

export class ShareSettings {
  readonly #on: ReadonlySet<ShareFeatureId>;
  /** Whether a note may be shared (the annotations Feature's `sharing` parameter); false: every note is its author's. */
  readonly sharedNotes: boolean;
  /** Whether people log in (AUTH_MODE=local): without, the runtime keeps no notes and sends no messages. */
  readonly logins: boolean;
  /** Whether a thread may be sent to the project's AI: in development, never in production. */
  readonly agent: boolean;

  constructor({ on, sharedNotes, logins, agent }: { on: Iterable<ShareFeatureId>; sharedNotes: boolean; logins: boolean; agent: boolean }) {
    this.#on = new Set(on);
    this.sharedNotes = sharedNotes;
    this.logins = logins;
    this.agent = agent;
  }

  /** The settings of an application: its design catalog's word on each Feature, its logins, and whether it is in production. */
  static read(specsDir: string, { logins, production }: { logins: boolean; production: boolean }): ShareSettings {
    const features = ShareSettings.#catalogFeatures(specsDir);
    const all = Object.values(ShareFeature);
    return new ShareSettings({
      on: all.filter((id) => features[id]?.enabled !== false),
      sharedNotes: features[ShareFeature.Annotations]?.parameters?.sharing !== false,
      logins,
      agent: !production,
    });
  }

  /** Whether the application offers this Feature: on in its catalog, and with logins. */
  has(feature: ShareFeatureId): boolean { return this.logins && this.#on.has(feature); }

  /** Whether the Feature is on in the catalog, whatever the logins (the pages keep notes in the browser without them). */
  enabled(feature: ShareFeatureId): boolean { return this.#on.has(feature); }

  /** What the pages read (GET /api/share): which choices the Share button offers. */
  toJSON() {
    return {
      logins: this.logins,
      annotations: this.enabled(ShareFeature.Annotations),
      sharedNotes: this.has(ShareFeature.Annotations) && this.sharedNotes,
      messaging: this.has(ShareFeature.Messaging),
      sharing: this.has(ShareFeature.Sharing),
      agent: this.has(ShareFeature.Annotations) && this.agent,
    };
  }

  static #catalogFeatures(specsDir: string): Record<string, CatalogEntry | undefined> {
    const file = path.join(modelFolder(specsDir), "catalog.json");
    if (!fs.existsSync(file)) return {};
    const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
    return (catalog.features ?? catalog.terms ?? {}) as Record<string, CatalogEntry | undefined>;
  }
}
