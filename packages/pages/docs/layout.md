# Page layout: one model

**Decided 2026-12-08** (the product owner: "go with the merge"). The two layout models are now one: the split tree of
the MDEX Layout Editor spec (`mdex/mde/docs/mdex-layout-editor-spec.md`), with what OWF's pages added on top of their
12-column grid (bpmn-server `docs/design/pages-decisions.md`, B1–B58). The grid level goes. Inside a block, OWF already used
this tree (B41, B46), and all six of OWF's pages are trees already (they convert: `src/from-grid.js`).

Code: `src/tree.js` (no DOM; tested alone, `test/tree.test.mjs`). Drawing: `src/react/Layout.jsx`.

## 1. The model

A page's layout is one **cell**, its root. A cell is either a **leaf** that holds one panel, or it is split by a
**group** into two or more cells. Never both.

```json
{ "id": "root", "group": { "orientation": "horizontal", "sizes": [41.67, 58.33], "cells": [
    { "id": "employee-list", "panel": "employee-list" },
    { "id": "right", "group": { "orientation": "vertical", "sizes": ["auto", "auto", "auto"], "cells": [
        { "id": "employee-detail", "panel": "employee-detail" },
        { "id": "skills", "panel": "skills" },
        { "id": "assignment-summary", "panel": "assignment-summary", "controls": { "maximize": false } } ] } } ] } }
```

| Field | Meaning | From |
|---|---|---|
| `id` | A cell's identity, stable, unique in the page. Renaming never changes it. | MDEX §13 |
| `name` | An optional label. | MDEX §13 |
| `panel` | The panel a leaf holds, by its name in the page's `panels`. `""` is an empty container, kept. | OWF B1, B42 |
| `controls` | The leaf's title bar and controls that are turned off (`bar`, `autoHide`, `min`, `max`, `close`). | OWF B37 |
| `resize` | `false`: people may not resize it on the live page. | OWF B53 |
| `group.orientation` | `horizontal`: cells side by side. `vertical`: one above the other. | MDEX §2 |
| `group.sizes` | One per cell. A number is a share of the group (relative; MDEX writes percentages). `"auto"`: as tall as its contents, and the page scrolls. | MDEX §9, OWF B49, B53 |
| `group.together` | `true`: its panels under one title bar, their titles joined (OWF B13). |
| `group.presentation` | `"tabs"`: one cell shown at a time, under tabs. Sizes are not needed. | MDEX `presentation`, OWF B6 |
| `classNames` | CSS classes for the cell. | MDEX |

A panel is in a page once. The panel says what it shows (its DataView). The cell only says where it goes. MDEX's
`items` (views, attributes, relations, operations bound to a cell) are not used: that binding belongs to the panel.

## 2. Rules a layout keeps (checked: `check`)

- Every cell has an id, and no two share one.
- A cell holds a panel or a group, never both.
- A group has at least two cells, an orientation, and one size per cell (except for tabs). A size is a positive number, or
  `"auto"` in a vertical group only.
- Each panel is in the page once, and it is one the page has.

There are no overlaps and no gaps to check: a tree cannot have them. With the grid, half the checks were about that.

## 3. Changes (each made on a copy and kept only when the layout stays right; undo and redo, OWF B48)

| Change | What it does | From |
|---|---|---|
| **Split** a cell | Into N cells, side by side or one above the other. Its panel stays in the first cell, or in the last when the new ones go before it. The new cells are empty containers. Equal sizes. A cell that is split already is split as a whole. | MDEX §5–6, OWF B45 |
| **Add a sibling** | A new empty cell before or after a cell, in its group. The numbers are made equal again; `auto` stays `auto`. | MDEX §7–8 |
| **Remove** a cell | With everything inside it. Its siblings share the room equally. A group left with one cell is collapsed: that cell takes the group's place. | MDEX §10–11 |
| **Unsplit** | The group goes, and the cell is an empty container again. | MDEX §12 |
| **Resize** | The boundary between two cells of a group is dragged. Only those two change: one gives, the other takes. Each keeps a minimum. | MDEX §9, OWF B50 |
| **Swap** | One panel's title bar dropped on another panel: the two panels change places. Each takes the other's cell and size. | OWF B23, B49 |
| **Place** | A panel put into an empty container. Its old cell goes, as in Remove. | OWF B42, B50, MDEX §17 (Placement) |
| **Dock** | A panel dropped on a cell's edge: the cell is split on that side, and the panel takes the new half. In a group that already runs that way, it becomes a sibling and takes half of that cell's room. Nothing else moves. | New: replaces OWF B44 (fit into empty space), since a tree has none |

## 4. A person's own layout (OWF B23, B49)

Anyone can resize and swap on a live page. That is kept for them, in their browser, as only what differs from the page:
`{ "sizes": { "<group cell id>": [...] }, "panels": { "<leaf id>": "<panel>" } }`.

Their view of the panels is kept the same way (src/react/panelView.js, OWF panels.js), and Reset layout clears it too:

- **The title bar**: a click folds the panel to its bar (Minimize), a double click maximizes it (Esc, or a click on its
  bar, puts it back). Its count, for a list. Dragged onto another panel: the two swap.
- **Its … menu**: Auto-hide or Keep open, Minimize or Show, Maximize or Restore, ⇄ Side by side or Stacked (the group it is
  in, for this person), Close; a list adds its **Columns** (each shown or not) and **Default columns and widths**. A click
  elsewhere, or Esc, closes the menu.
- **Auto-hide**: the panel is a strip with its title; a click opens it, a click elsewhere folds it again.
- **Folded beside others** (in a group side by side): an upright strip, its room given to the others.
- **Its bottom edge**: its height, kept; a double click there: as tall as its contents again.
- **A list's columns**: moved by dragging a header onto another, resized by a header's edge.
- **View ▾**: every panel of the page, on or off (a closed one comes back here); Reset layout; Design this page…
- **Tabs**: the open one is on the address (`?tab.<cell>=<panel>`), with the page's context: a link opens the same tab.
- **Nothing to show** (OWF B30): a panel whose part needs a choice there is none of (or a Detail with no record) is not
  drawn, and the others take its room. A list with no rows still says "None.".

A person's layout is used only while it still fits the page: every id is there, every group has as many sizes, and the panels are the
page's panels, each once. Otherwise none of it is used (never a mix of theirs and the page's). **Reset layout** clears it.

## 5. The designer (administrators, OWF B26)

The designer makes the changes in §3 on the page's own layout and saves it as the page's JSON for everyone. Every change
is checked (§2) before it is kept. A change that would break a rule is refused with the reason. Undo and redo cover the
whole session.

*Built (src/react/Designer.jsx, src/server/pages-store.js).* **Design this page** opens a bar over the live page:

- Click a panel to select it; **Select the group around it** climbs to its group. For the selected cell: **Split into**
  2–4, side by side or one above the other; **Add before**, **Add after**; **Unsplit** (a group); **Title bar** on or off;
  **Remove** (a group: asks first).
- **+ Add panel** lists the page's panels that are not in the layout; one chosen goes below the selected cell.
- An empty container offers **Put a panel…** (a panel already on the page moves there), or takes one dropped on it.
- A title dropped on another title: the two swap. Dropped on a panel's edge (left, right, top, bottom): placed there (dock).
- Boundaries drag as on the live page; one drag is one step of undo. **Undo**, **Redo** (Ctrl+Z, Ctrl+Y); Esc deselects.
- **Save for everyone** writes the page with its layout (checked again on the server: refused with what is wrong).
  **Back to the original** removes the saved one. **Discard** asks when something changed.

A panel the layout leaves out is not a problem (§2): it waits in + Add panel.

## 6. The OWF decisions, one by one

| OWF | Here |
|---|---|
| B1 the 12-column grid, blocks at x, y, w, h | **Changed**: the tree. A block is a leaf. |
| B2, B37 a title bar per block, its controls | Carried: per leaf (§4: click, double click, … menu, auto-hide, maximize, close, View ▾). |
| B6 tabs | Carried: a group with `presentation: "tabs"`. |
| B9, B17 a block's right edge moves a page-wide boundary | **Changed**: the boundary between two cells (§3 Resize). |
| B13 panels together | Carried: a group with `together: true`, one title bar. |
| B23 swap by title bar | Carried (§3 Swap). |
| B26 the designer | Carried (§5), with the tree's changes. |
| B30 a panel with nothing to show is left out | Carried: its cell is not drawn, and its siblings share the room. |
| B41, B43, B46 splits inside a block | They are the model now. |
| B42 empty containers | Carried: `panel: ""`. |
| B44 a block fitted into empty space | **Dropped**: a tree has no empty space. Dock (§3) instead. |
| B45 split into 2, on a side | Carried: Split, N = 2, before or after. |
| B47 a block sized by its edges | **Changed**: boundaries (§3 Resize). |
| B48 undo and redo | Carried. |
| B49, B50 a split's sizes, two neighbours share | Carried: sizes, Resize. |
| B53 as tall as its contents; a height by the bottom edge | Carried: `"auto"`; a person's height kept (§4); `resize: false`. |
| panels.js: auto-hide strip, fold sideways, ⇄, table columns, counts | Carried (§4). |

## 7. Still to add

- **Narrow screens**: a horizontal group stacks one above the other below a width.
- **The customizer**: every page, where its layout comes from (written or saved), new pages.
- **Who may design**: the sample has no sign-in; an application passes `canDesign` for its administrators.
- **OWF**: its pages stay on the grid until OWF takes this framework from MDE. They convert with `fromGrid`.
