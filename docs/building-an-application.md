# Building an application on the MDE runtime

For the AI or the developer who builds an application. **Read this page, not the framework's source.** It says what
you write, in what format, and what you must not write because the framework already does it. Formats in full:
the design schema the runtime ships (`@ai-mde/runtime/contract/capability-design.schema.json`, Method
`metamodel/design/model/capability-design.md`).

## What you write, and what you do not

| You write | The framework gives (do not write it) |
|---|---|
| `specs/design/`: the design, compiled from the requirements | the API (`/api/<Entity>`), transactions, validation, refusals |
| Entity Classes: only a `code` rule's method, a custom operation, a hook | authorization: the engine applies `authorization.json` to every call |
| `app/data/seed.json`: sample records | login, users, sessions (`@ai-mde/auth`) |
| pages of your own, only where a profile page does not serve | the pages: a profile page per main entity (`@ai-mde/pages`, `<RuntimeApp />`) |
| tests of your rules and of who may do what, through the API | tooling: `package.json`, scripts, Vite, the App Runner (`mde init --stack mde-runtime`) |

Start from `mde init <folder> --stack mde-runtime`: the application already starts (`npm start`) and shows its pages.

## The design: `specs/design/`

```text
specs/design/
  capabilities/<capability>/design.json   one per capability: its entities, rules, use cases, pages
  authorization.json                      who may run each operation (the roles, by id)
  catalog.json                            the Features every entity or the application applies
```

A `design.json` needs `type`, `capability` (its folder's name), `realizes`, `entities`, `rules`, `useCases`, `pages`
(`{}` when none), and may have `events` and `subscriptions`. An entity, in brief:

```json
"Order": {
  "realizes": "specs/requirements/capabilities/sales/order/order.md",
  "title": "Order", "plural": "Orders", "description": "A customer's order.",
  "storage": { "table": "orders" },
  "attributes": {
    "id":     { "title": "Id", "businessType": "uuid", "column": "id", "type": "uuid", "nullable": false, "key": "primary" },
    "number": { "title": "Number", "businessType": "string", "column": "number", "type": "text", "nullable": false },
    "status": { "title": "Status", "businessType": "enum", "values": ["Open", "Shipped", "Cancelled"], "column": "status", "type": "text", "nullable": false, "default": "Open" }
  },
  "relationships": {
    "customer": { "title": "Customer", "column": "customer_id", "references": "Customer", "nullable": false, "onDelete": "restrict", "kind": "association" }
  },
  "label": ["number"],
  "states": { "attribute": "status", "values": ["Open", "Shipped", "Cancelled"], "initial": "Open",
              "transitions": [{ "from": "Open", "to": "Shipped", "operation": "ship" }, { "from": "Open", "to": "Cancelled", "operation": "cancel" }] },
  "features": { "audit-trail": {} },
  "operations": {
    "create": { "inputs": ["number", "customer"], "outputs": "record", "enforces": [{ "rule": "order-number-set", "where": "service", "refusal": { "status": 422, "code": "business-rule" } }] },
    "read":   { "inputs": [], "outputs": "record" },
    "update": { "inputs": ["number"], "outputs": "record" },
    "ship":   { "title": "Ship", "inputs": [], "outputs": "record" },
    "cancel": { "title": "Cancel", "inputs": [], "outputs": "record" }
  }
}
```

- **businessType:** `uuid`, `string`, `text`, `number`, `integer`, `decimal`, `boolean`, `date`, `datetime`, `enum`
  (with `values`).
- **A relationship** is a to-one reference held by this entity. Its `kind`:
  - `composition`: this record is a part of the one it references, with `onDelete: "cascade"`. Deleting the parent
    deletes it, and it is edited in the parent's profile page. Give a part a `delete` operation.
  - `association` or `reference`: a link to a record with its own life.
- **Every state move is a named operation** in `transitions` (`ship`, `cancel`, `approve`): never move the state by
  `update`. Each becomes a button on the record's page, for the roles `authorization.json` gives it.
- **`read`** covers reading one record and the list.
- **An operation that is none of these** (no CRUD, no transition) is a custom operation: write its method (below).
- **`features`** applies an optional Feature: `audit-trail`, `optimistic-concurrency` (it adds `version`),
  `soft-delete`, `immutable-record`, `user-account` (the records that are people log in).

**Rules** (`rules`, by id), each with `realizes`, `title`, `text`, `entity`, `kind`, `message`:

| kind | says | example |
|---|---|---|
| `constraint` | on every change, when `when` holds (always, without it), none of `forbid` may | `"forbid": { "endDate": { "condition": "less", "field": "startDate" } }` |
| `precondition` | `when` must hold for the operations that `enforces` it | `"when": { "budget": { "condition": "present" } }` |
| `unique` | no other record has the same `attributes` | `"attributes": ["email"]` |
| `code` | anything a condition cannot say: your Entity Class's `method` decides | `"method": "withinCapacity"` |

Conditions: `present`, `absent`, `equals`, `notEquals`, `in`, `notIn`, `less`, `atMost`, `greater`, `atLeast`,
against a `value` or another `field`. An operation names the rules it checks in `enforces`; only a `code` rule may
be enforced by another entity's operation. Each `enforces` entry is `{ "rule", "where": "service", "refusal": { "status", "code" } }`.

**Use cases** (`useCases`, by id): `realizes`, `title`, `goal`, `steps` (sentences), `actors` (role ids),
`operations` (`Entity.operation`), `pages` (page ids, may be `[]`). **Pages** are not in `design.json`: the
`pages` section stays `{}`. Pages are the UI definition's (below).

**`authorization.json`:** `"roles": { "<roleId>": { "title": "…", "description": "…" } }`, then per entity each
operation and its roles: `"Order": { "read": ["clerk", "manager"], "create": ["clerk"], "ship": ["manager"], "cancel": [] }`.
Every entity must be named; an operation no role may run is listed with `[]`. `mde authorization` derives it from
the use cases' actors.

**`catalog.json`:** `{ "type": "design-catalog", "features": { … }, "defaults": { "application": [...], "entity": [...] } }`:
the Features every entity (`entity`) or the application (`application`, for example `standard-errors`,
`role-based-access`) applies.

The runtime validates the design when it starts, and refuses to start with a list of every problem: read it.

## Your UI definition: `specs/design/ui.json`

The application's UI is a **runtime schema** (`@ai-mde/runtime/schemas/ui.schema.json`). Your application's
definition, `specs/design/ui.json`, must be valid against it. The runtime checks it when it starts, against the
schema and against the data model and the roles, and an invalid one stops the start with every problem listed.
The running application serves it at `GET /meta/ui`, the schema at `/meta/ui/schema`, and the resolved pages at
`/meta/ui/catalog`.

A profile page needs no definition. Everything you choose is here, as your recommendation for the user to approve:

```json
{
  "$schema": "@ai-mde/runtime/schemas/ui.schema.json",
  "style": { "accent": "#2457c5", "density": "comfortable" },
  "navigation": {
    "manager": { "landing": "sales-dashboard", "menu": ["order", "customer"] },
    "clerk":   { "landing": "order", "menu": ["customer"] }
  },
  "profiles": {
    "OrderStatusType": { "omit": true },
    "Order": { "columns": ["number", "customer", "status"], "hidden": ["internalNote"], "children": ["orderLines", "shipments"], "tabs": true }
  }
}
```

- **Page ids** are lower case with hyphens:
  - a profile's is its entity's name in kebab case (`order`, `order-line`);
  - every other page's is its key in `pages`.
- **`navigation`**, per role: its landing page, then its menu. A role with none gets its dashboards, then every
  profile it may read.
- **`profiles`**, per entity:
  - `omit` leaves out a profile that no one starts from (a list of types);
  - `columns` sets the list's columns, in order;
  - `hidden` lists fields not shown;
  - `children` sets which records that refer to it are shown, and in what order (the relationships' names);
  - `tabs: false` stacks them instead of tabs.
- **`pages`**: every page that is not a profile, by id.
  - **A dashboard:**
    `"sales-dashboard": { "kind": "dashboard", "title": "Sales", "roles": ["manager"], "measures": [{ "title": "Open orders", "entity": "Order", "aggregate": "count", "where": { "status": "Open" } }] }`.
    A measure is `{ title, entity, aggregate: count|sum|avg|min|max, attribute?, where?, by? }`. A measure no
    condition can say (one that depends on today's date) is a page of your own.
  - **A page of your own**, for the page catalog:
    `"shipping-desk": { "kind": "page", "title": "Shipping desk", "roles": ["manager"], "serves": [{ "entity": "Order", "function": "ship" }], "record": "order" }`.
    Its React page goes in `<RuntimeApp pages={{ "shipping-desk": … }} />`.

### Links: the page catalog

A link never names a page. It names an **entity and a function**, `{ entity, function, record? }`, and the page
catalog says which page performs it for the person's roles. It is like the yellow pages.

- **The catalog** lists every page: a profile per main entity (its `list`, `view`, `create`, `edit`, `delete`,
  its operations, and its parts'), a dashboard per designed one, and the pages `ui.json` declares.
- **Preference:** a declared page comes before a profile, and a profile before a dashboard.
- **Read it before you link:** `mde pages` writes it to `specs/design/page-catalog.json` (generated, never
  edited).
- **In the pages:** a reference is already a link to its record's page. In a page of your own, use
  `useNavigation()` from `@ai-mde/pages/react`: `nav.open({ entity: "Customer", function: "view", record: id })`.
  It returns false when no page performs it for this person.

## Your code: Entity Classes, `app/backend/`

Name each class in your application's `entityClasses` (`app/backend/app.ts`). Write a class only for an entity that
needs one.

```ts
import { EntityClass, type Context } from "@ai-mde/runtime";

export class Order extends EntityClass {
  // A code rule's method (the design's "method"): true, or refuse with the reason.
  async withinCreditLimit(record: Record<string, unknown>, ctx: Context) {
    const customer = await ctx.tx.get("Customer", String(record.customer));
    return Number(customer?.openTotal ?? 0) < 10000 || this.refuse("The customer is over their credit limit.");
  }

  // A custom operation, named as in the design: POST /api/Order/duplicate { id }.
  async duplicate(record: Record<string, unknown>, ctx: Context) {
    // Change records only through ctx.tx.run: each step is authorized, checked and audited, all in one transaction.
    return ctx.tx.run("Order", "create", { data: { number: `${record.number}-copy`, customer: record.customer } });
  }
}
```

- `ctx.input` holds a custom operation's inputs; `ctx.tx.get`, `ctx.tx.records` read in the transaction;
  `ctx.principal` is who is calling.
- A hook (`beforeCreate`, `afterUpdate`, …) calls `super`.
- Never open a transaction, skip authorization, or write a record other than through `ctx.tx.run`.
- A record-scope rule (who sees which records) beyond the Features is an `Authorizer` given in `configure(c)`; ask
  before writing one.

## Data, pages, tests

- **`app/data/seed.json`:** `{ "<Entity>": [ { …attributes… } ] }`, loaded once, as the system, when
  `app/data/data.json` does not exist (`npm run reset` removes it). A reference holds the other record's `id`:
  give seeded records their ids.
- **Pages:** `<RuntimeApp />` draws a profile page for each main entity (its list, the chosen record, the records
  that refer to it, its parts edited in place), with a menu by role. Write a page of your own only for what a
  profile does not do (a dashboard measure, a step-by-step flow), passed as `<RuntimeApp pages={{ … }} />`, and call
  the runtime only through `app/frontend/src/api.ts`.
- **Tests** go in `app/tests/*.test.ts`, through the API against the running application (`npm run verify` starts it
  and sets `MDE_APP_URL`).
  - **Who is calling.** With `AUTH_MODE=none`, a request names its role in the `x-role` header. With logins
    (`AUTH_MODE=local`, `AUTH_BYPASS=1` in development), `POST /api/__mde/session { "role": "<roleId>" }` gives a
    `{ token }` to send as `Authorization: Bearer <token>`.
  - **What to prove.** For each rule, one change it accepts and one it refuses, the refusal's `rule` being the
    rule's id. For each operation, a role that may run it and one that may not (`403`).
  - **A refusal** is `{ code, message, rule? }`, with its status: `400` invalid input, `401`, `403`, `404`, `409`,
    and `422` business rule.

## Commands

| | |
|---|---|
| `npm start`, `npm stop`, `npm run status`, `npm run restart` | the App Runner: the application in the background, on `MDE_RUNTIME_PORT` |
| `npm run dev` | the application in the foreground |
| `npm test`, `npm run verify` | the tests; `verify` starts the application first |
| `npm run build` | the pages for production |
| `npm run reset` | the records back to the seed (removes `app/data/data.json`; the next start loads the seed) |
| `mde probe` | from outside: every operation exposed, each role allowed or refused as `authorization.json` says |
