# @omnibuilder/help

Online help for MDE applications: the application's **user guide**, beside the page it is about, with what the **design** says of that page for the user who is reading it ([docs/online-help.md](../../docs/online-help.md)).

- **The guide's section for the page.** `app/docs/user-guide.md` gives each designed page a section, anchored by the page's id in the page set (`<a id="cases"></a>` before its heading).
- **What the design says of the page, for this user:** the actions their roles allow (the Authorization), the fields, the rules those actions enforce and the messages they refuse with, and the pages it links to.

## On the MDE runtime

The runtime serves it: nothing to add but the panel.

## In a NestJS application

```ts
import { HelpModule } from "@omnibuilder/help/nest";

@Module({ imports: [AuthModule.forRoot({ auth }), HelpModule.forRoot({ project: PROJECT_DIR, auth })] })
export class AppModule {}
```

It reads `specs/design/` (the pages, entities and rules), `specs/design/authorization.json` (who may do what) and `app/docs/user-guide.md`, and serves:

| Route | |
|---|---|
| `GET /help/route?path=/cases/123` | the help of the page a route is |
| `GET /help/page/<id>` | a page's help, by its id |
| `GET /help/files/<file>` | the guide's images |

A page with no help for the caller is 404.

## The panel (React)

```tsx
import { HelpPanel } from "@omnibuilder/help/react";

<div className="layout">
  <main>{page}</main>
  <HelpPanel path={location.pathname} baseUrl={RUNTIME_URL} />
</div>
```

It has class names (`mde-help`, `mde-help__guide`, `mde-help__actions`, `mde-help__fields`, `mde-help__rules`, `mde-help__links`, `mde-help__toggle`) and no styling of its own. `useHelp(path)` gives the help alone, for a panel of the application's own (a Carbon right-hand panel).

## The core

```ts
import { HelpService } from "@omnibuilder/help";
const help = HelpService.forProject(projectDir);
help.routeHelp("/cases/123", { roles: ["hrAdministrator"] });
```
