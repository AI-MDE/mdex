// The user guide (app/docs/user-guide.md; the Method's user-guide Feature), by its sections. A
// section begins at an anchor, `<a id="<page>"></a>`, before a heading, and runs to the next
// heading of the same level or higher. A page's section is the one anchored by the page's id in the
// page set. Read when first asked, and again whenever the file has changed.
import fs from "node:fs";
import type { GuideSection } from "./types.ts";
import { MarkdownRenderer } from "./MarkdownRenderer.ts";

type Section = { title: string; markdown: string };
const ANCHOR = /^<a id="([^"]+)"><\/a>$/;
const HEADING = /^(#{1,6})\s+(.*)$/;

export class UserGuide {
  readonly file: string;
  readonly #renderer: MarkdownRenderer;
  #read: { mtimeMs: number; sections: Map<string, Section> } | null = null;

  constructor(file: string, renderer = new MarkdownRenderer()) {
    this.file = file;
    this.#renderer = renderer;
  }

  /** The section anchored `anchor`, or null: no guide yet, or no section for it. */
  section(anchor: string): GuideSection | null {
    const found = this.#sections().get(anchor);
    return found ? { anchor, title: found.title, markdown: found.markdown, html: this.#renderer.render(found.markdown) } : null;
  }

  /** The anchors it has a section for. */
  anchors(): string[] { return [...this.#sections().keys()]; }

  #sections(): Map<string, Section> {
    let mtimeMs: number;
    try { mtimeMs = fs.statSync(this.file).mtimeMs; } catch { return new Map(); }
    if (this.#read?.mtimeMs !== mtimeMs) this.#read = { mtimeMs, sections: UserGuide.parse(fs.readFileSync(this.file, "utf8")) };
    return this.#read.sections;
  }

  /** Its sections, by anchor: from `<a id="x"></a>` and the heading after it, to the next heading as high or higher. */
  static parse(text: string): Map<string, Section> {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const sections = new Map<string, Section>();
    for (let i = 0; i < lines.length; i++) {
      const anchor = lines[i].trim().match(ANCHOR)?.[1];
      if (!anchor) continue;
      let h = i + 1;
      while (h < lines.length && !lines[h].trim()) h++;
      const heading = lines[h]?.match(HEADING);
      if (!heading) continue;
      const level = heading[1].length;
      let end = h + 1;
      while (end < lines.length) {
        const next = lines[end].match(HEADING);
        if (next && next[1].length <= level) break;
        end++;
      }
      // The next section's anchor, just above its heading, is not part of this one.
      let last = end;
      while (last > h + 1 && (!lines[last - 1].trim() || ANCHOR.test(lines[last - 1].trim()))) last--;
      sections.set(anchor, { title: heading[2].trim(), markdown: lines.slice(h + 1, last).join("\n").trim() });
    }
    return sections;
  }
}
