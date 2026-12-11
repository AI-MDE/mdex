---
type: proposal
title: Online help, beside the page
status: built (Method 0.3.151, @omnibuilder/help 0.1.0, @omnibuilder/runtime 0.8); HR-Prototypex has its user guide (all 17 pages) and the panel, proven by its UI tests. Beside it since 2026-12-09: the pages' Help add-on (`@omnibuilder/pages` 0.14), a "?" by each field, column, filter and panel showing the design's description
date: 2026-10-20
---

# Online help, beside the page

Online help is the **user guide**, shown in the application beside the page it is about. There is one user documentation: the guide the Method already requires of an application with a user interface ([user-guide](https://github.com/AI-MDE/mde/blob/main/method/features/documentation/user-guide.md): `app/docs/user-guide.md`, every use case step by step, a screenshot per step taken by the UI test that proves it). The help panel is a second way to read it: on the right of every page, the guide's section for that page.

Under the section, the panel adds what the **design** says about the page, which no guide needs to repeat and which cannot go stale: what this user may do here, the fields, and the rules that may refuse them. The same help, from one package, is served by the MDE runtime and by a NestJS application.

(An earlier prototype, demo7, had a Help section copied into its frontend by hand: a list of pages and use cases. It went stale with the first change and did not follow the user. This replaces it.)

## 1. The guide, by page

The user guide keeps the structure the Method asks of it (what the application is for, its roles, sign-in, navigation, then each use case) and gives **each designed page a section**, anchored by the page's id in the page set:

```markdown
<a id="cases"></a>
## Cases

The cases you coordinate, newest first. Open one to see its tasks; New case starts one.

![The cases list](screenshots/cases.png)

How to: [Coordinate case work](#coordinate-case-work).
```

A section says what the page is for and how to use it, in the guide's words, with its screenshot; it links the use-case walkthroughs that pass through it. The rest of the guide (the introduction, the walkthroughs) is read in the guide.

## 2. What the panel shows

For the page the user is on:

| Part | From |
|---|---|
| **The page's section** of the user guide | `app/docs/user-guide.md`, the section anchored by the page's id; its images from `app/docs/` |
| **What you can do here** | the page's `actions` the caller may run (`Entity.operation`, the Authorization's grant), by the operation's title |
| **The fields** | the page's `fields`: each attribute's title, description, its values (an enum), whether it is required |
| **What may refuse you** | the rules the page's operations enforce: the rule's title, statement, and the message the user sees |
| **Where to go next** | the page's `links`, by the linked pages' titles |

An action the caller's roles do not grant is left out: the panel says what this user can do here. A page the caller may not open has no help for them. A page with no section in the guide yet shows the design's part alone; a page not designed shows nothing, never an error.

## 3. The package: `@omnibuilder/help`

Like `@omnibuilder/auth`: one core with no framework, an adapter for each server, a client.

| Part | What it is |
|---|---|
| `UserGuide` | the guide, read once and again when it changes: its sections by anchor, each as Markdown, with its images' paths |
| `PageCatalog` | the design's pages, entities, operations and rules (from the application's model, or read from `specs/design/`); `pageFor(route)`: the page a route is (the design's `route`, `:id` matching any value) |
| `HelpService` | `pageHelp(pageId, principal)` and `routeHelp(route, principal)`: a `PageHelp` (`{ page, title, guide, actions, fields, rules, links }`), the actions filtered by the caller's grants |
| `/node` | `HelpRoutes`: `GET /help/page/<id>`, `GET /help/route?path=/cases/123`, `GET /help/files/<image>` |
| `/nest` | `HelpModule.forRoot({ project })`: the same routes, as a controller; the principal from the application's auth |
| `/react` | `useHelp(path)` and `<HelpPanel />`: the panel, with a few class names and no styling of its own, so a Carbon application and a plain one each style it |

**The MDE runtime** gives it the model it has loaded, so the design is not read twice, and serves the routes beside its API. **A NestJS application** gives it its project folder: it reads the same `specs/design/` files and the same guide.

## 4. The panel

- On the right of every page, collapsible: open by default on a wide screen, closed on a narrow one; remembered per browser.
- It follows the page: when the route changes, the help does.
- The guide's section first, as written; the design's part below it, in business terms (no code names, routes or status codes).

## 5. The Method

- **[user-guide](https://github.com/AI-MDE/mde/blob/main/method/features/documentation/user-guide.md)** gets: a section per designed page, anchored by its page-set id, linking the walkthroughs that pass through it; a check that every designed page has one.
- **A new optional Feature `online-help`** (application, applied in the requirements, in the Domain's `## Features`): the guide is shown beside each page, with the design's facts for the caller. Promises: *page-section-shown*, *only-what-you-may*, *follows-the-page*, *design-facts-match*.
- **The stacks** name the realization: `mde-runtime` (the runtime serves `/help`), `nest-carbon` (`HelpModule`; the panel in Carbon's right-hand panel).
- The application adds the panel to its layout once. Nothing is written per page but the guide's section.

## 6. Order of work

1. The Method: `user-guide`'s page sections and their check; the `online-help` Feature; the stacks.
2. `@omnibuilder/help`: `UserGuide`, `PageCatalog`, `HelpService`, and their tests.
3. The Node routes, and the MDE runtime serving them from its loaded model.
4. The NestJS module.
5. The React hook and panel.
6. HR-Prototypex writes its user guide (it has none yet) and adds the panel (the app agent).
