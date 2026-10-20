// The user guide's Markdown as HTML, for the panel: headings, paragraphs, lists, emphasis, code,
// links and images, and nothing else. Every piece of text is escaped; a link or an image is kept
// only when it is relative or http(s), so the guide cannot put script in the page. A relative
// image or link is given through `resolve` (the help's route for the guide's files).

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** http(s), an anchor, or a relative path; never `javascript:`, `data:` or another scheme. */
const SAFE_URL = /^(https?:\/\/|#|\.{1,2}\/|[\w.-]+(\/|$|#|\?))/i;
const ANCHOR = /^<a id="[^"]*"><\/a>$/;

export class MarkdownRenderer {
  readonly #resolve: (url: string) => string;

  /** `resolve`: a relative URL (an image beside the guide) to the one the browser asks for. */
  constructor(resolve: (url: string) => string = (url) => url) {
    this.#resolve = resolve;
  }

  render(markdown: string): string {
    const out: string[] = [];
    let list: "ul" | "ol" | null = null;
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length) { out.push(`<p>${this.inline(paragraph.join(" "))}</p>`); paragraph = []; }
    };
    const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of markdown.split("\n")) {
      const line = raw.replace(/\s+$/, "");
      if (ANCHOR.test(line.trim())) continue;
      if (!line.trim()) { flush(); closeList(); continue; }
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flush(); closeList();
        // One level below the panel's own title.
        const level = Math.min(heading[1].length + 1, 6);
        out.push(`<h${level}>${this.inline(heading[2])}</h${level}>`);
        continue;
      }
      const bullet = line.match(/^\s*[-*]\s+(.*)$/);
      const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (bullet || numbered) {
        flush();
        const kind = bullet ? "ul" : "ol";
        if (list !== kind) { closeList(); out.push(`<${kind}>`); list = kind; }
        out.push(`<li>${this.inline((bullet ?? numbered)![1])}</li>`);
        continue;
      }
      closeList();
      paragraph.push(line.trim());
    }
    flush();
    closeList();
    return out.join("\n");
  }

  /** One line: images, links and code, then bold and italic; everything else escaped. */
  inline(text: string): string {
    const parts: string[] = [];
    const pattern = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|`([^`]+)`/g;
    let at = 0;
    for (const m of text.matchAll(pattern)) {
      parts.push(this.#emphasis(escape(text.slice(at, m.index))));
      if (m[2] !== undefined) {
        parts.push(SAFE_URL.test(m[2]) ? `<img src="${escape(this.#resolve(m[2]))}" alt="${escape(m[1])}">` : escape(m[1]));
      } else if (m[4] !== undefined) {
        const href = m[4].startsWith("#") || /^https?:/i.test(m[4]) ? m[4] : this.#resolve(m[4]);
        parts.push(SAFE_URL.test(m[4]) ? `<a href="${escape(href)}">${this.#emphasis(escape(m[3]))}</a>` : this.#emphasis(escape(m[3])));
      } else {
        parts.push(`<code>${escape(m[5])}</code>`);
      }
      at = m.index! + m[0].length;
    }
    parts.push(this.#emphasis(escape(text.slice(at))));
    return parts.join("");
  }

  #emphasis(escaped: string): string {
    return escaped.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  }
}
