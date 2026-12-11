// "Send to the agent" (mde specs/design/framework/share-component.md): a thread handed to the project's AI lands where
// the agent reads the user's requests today, the Workbench's page annotations (the Method's Annotation:
// work/notes/page-annotations.jsonl in the project, one JSON object per line). It is appended as one more line, in the
// Workbench's own shape, with the page, the element, the record and the screenshot (copied beside the file). The
// agent marks it done and writes its `answer` there; the runtime reads that answer back as a reply to the thread.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Thread } from "./types.ts";

/** A Workbench page annotation, as the Method's Annotation describes it, with where it came from. */
type PageAnnotation = {
  id: string; pagePath: string; target: unknown; note: string; screenshot: string | null; done: boolean; destination: string; createdAt: string;
  answer?: string; from?: { application: string; thread: string; entity?: string; recordId?: string; author: string };
};

export class AgentNotes {
  readonly file: string;
  readonly #project: string;
  readonly #application: string;

  /** `project`: the application's project folder; the notes are in its work/notes/. */
  constructor(project: string) {
    this.#project = project;
    this.#application = path.basename(project);
    // The notes folder the project's mde.json names (`notes`; left out, `<work>/notes`): the agent and the Workbench read it from there too.
    let manifest: { notes?: string; work?: string } = {};
    try { manifest = JSON.parse(fs.readFileSync(path.join(project, "mde.json"), "utf8")); } catch { /* the conventional folders */ }
    this.file = path.join(path.resolve(project, manifest.notes || path.join(manifest.work || "work", "notes")), "page-annotations.jsonl");
  }

  /** Hands the thread to the agent: one more note in the file; its id. `screenshot`: the thread's image file, copied beside it. */
  send(thread: Thread, screenshot: string | null): string {
    const id = randomUUID();
    const folder = path.dirname(this.file);
    fs.mkdirSync(folder, { recursive: true });
    let image: string | null = null;
    if (screenshot && fs.existsSync(screenshot)) {
      const copy = path.join(folder, `${id}${path.extname(screenshot)}`);
      fs.copyFileSync(screenshot, copy);
      image = path.relative(this.#project, copy).split(path.sep).join("/");
    }
    const element = thread.element;
    const note: PageAnnotation = {
      id, pagePath: thread.page ?? "", screenshot: image, done: false, destination: "", createdAt: new Date().toISOString(),
      target: element ? { selector: element.path ?? "", text: element.text ?? "", tag: element.tag ?? "", ...(element.id ? { id: element.id } : {}), ...(element.testid ? { testid: element.testid } : {}) } : null,
      note: AgentNotes.#text(thread),
      from: { application: this.#application, thread: thread.id, ...(thread.entity ? { entity: thread.entity, recordId: thread.recordId } : {}), author: thread.author.name },
    };
    // Appended, never rewritten: the Workbench reads the file again before each change of its own.
    fs.appendFileSync(this.file, JSON.stringify(note) + "\n");
    return id;
  }

  /** The agent's answer to a note, once it has written one; null before. */
  answerOf(noteId: string): string | null {
    if (!fs.existsSync(this.file)) return null;
    for (const line of fs.readFileSync(this.file, "utf8").split(/\r?\n/)) {
      if (!line.includes(noteId)) continue;
      try {
        const note = JSON.parse(line) as PageAnnotation;
        if (note.id === noteId) return typeof note.answer === "string" && note.answer.trim() ? note.answer.trim() : null;
      } catch { /* a line that isn't JSON is the Workbench's to report */ }
    }
    return null;
  }

  /** The request as the agent reads it: the thread's comments, each with its author, and the record it is on. */
  static #text(thread: Thread): string {
    const lines = thread.comments.map((c, i) => (i === 0 ? c.text : `${c.author.name}: ${c.text}`));
    if (thread.entity) lines.push(`(On the record ${thread.entity} ${thread.recordId}.)`);
    return lines.join("\n\n");
  }
}
