// Where a note is on a page (mde specs/design/framework/share-component.md; the Method's annotations Feature, "Finding
// the element again"): an element is recorded by its `id`, its `data-testid` and its DOM path, and found again in that
// order (stable selectors first, the path last). Moved here from the Workbench's annotation-core.mjs, which imports it
// (served at /annotation-anchor.mjs). No React, no framework: plain DOM.

export class Anchor {
    /** The most characters of an element's text kept with its anchor (to say what it was). */
    static TEXT = 140;

    /**
     * An element's anchor, `{ id?, testid?, path, text, tag }`: `path` is the chain of `tag:nth-of-type(n)` from `root`
     * (the page's body by default) down to it. None for what is not an element.
     */
    static describe(element, root = null) {
        if (!(element instanceof Element)) return null;
        const scope = root instanceof Element ? root : document.body;
        const parts = [];
        for (let node = element; node && node !== scope && node.parentElement; node = node.parentElement) {
            const same = [...node.parentElement.children].filter(c => c.tagName === node.tagName);
            parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${same.indexOf(node) + 1})`);
        }
        const id = element.id || undefined, testid = element.getAttribute('data-testid') || undefined;
        return {
            ...(id ? { id } : {}), ...(testid ? { testid } : {}),
            path: parts.join(' > '), text: (element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, Anchor.TEXT), tag: element.tagName.toLowerCase(),
        };
    }

    /**
     * The element an anchor names, under `scope` (an element, or the document): by its id, then its data-testid, then
     * its path from the scope (`selector`, as the Workbench kept it before, counts as the path). None when it is gone:
     * the note is then listed as detached, never dropped.
     */
    static find(anchor, scope = document) {
        if (!anchor) return null;
        const root = scope instanceof Document ? scope.body : scope;
        if (!root) return null;
        const by = selector => { try { return root.querySelector(selector); } catch { return null; } };
        if (anchor.id) { const e = by(`#${Anchor.escape(anchor.id)}`); if (e) return e; }
        if (anchor.testid) { const e = by(`[data-testid="${Anchor.escape(anchor.testid)}"]`); if (e) return e; }
        const path = anchor.path ?? anchor.selector;
        if (!path) return null;
        // From the scope itself first (the path was taken from it), then anywhere under it, as the Workbench found it.
        return by(`:scope > ${path}`) ?? by(path);
    }

    /** Text made safe inside a CSS selector. */
    static escape(value) {
        return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : String(value).replace(/[^a-zA-Z0-9_-]/g, c => `\\${c}`);
    }
}
