// A note's screenshot, kept as a file beside the application's data (app/data/screenshots/<thread>.<ext>), never in
// the store: the store keeps only its file name.
import fs from "node:fs";
import path from "node:path";
import { invalid } from "../engine/errors.ts";

const IMAGE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
const CONTENT_TYPE: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

export class Screenshots {
  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  /** Stores a screenshot sent as a data URL (a PNG, JPEG or WebP) for a thread; its file name. */
  save(threadId: string, dataUrl: string): string {
    const match = IMAGE.exec(dataUrl);
    if (!match) throw invalid("The screenshot is not a PNG, JPEG or WebP image (a data: URL)");
    const name = `${Screenshots.#safe(threadId)}.${match[1]}`;
    fs.mkdirSync(this.folder, { recursive: true });
    fs.writeFileSync(path.join(this.folder, name), Buffer.from(match[2], "base64"));
    return name;
  }

  /** A stored screenshot's bytes and type; null when its file is gone. */
  read(name: string): { bytes: Buffer; contentType: string } | null {
    const file = this.pathOf(name);
    if (!file || !fs.existsSync(file)) return null;
    return { bytes: fs.readFileSync(file), contentType: CONTENT_TYPE[path.extname(file).slice(1)] ?? "application/octet-stream" };
  }

  /** The file of a stored screenshot, inside the folder (a name that would leave it is none). */
  pathOf(name: string): string | null {
    const file = path.resolve(this.folder, name);
    return file.startsWith(path.resolve(this.folder) + path.sep) ? file : null;
  }

  /** Removes a thread's screenshot, when it has one. */
  remove(name: string | null): void {
    const file = name ? this.pathOf(name) : null;
    if (file) fs.rmSync(file, { force: true });
  }

  static #safe(id: string) { return id.replace(/[^A-Za-z0-9_-]/g, "") || "screenshot"; }
}
