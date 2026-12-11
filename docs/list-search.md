---
type: proposal
title: List search, by field, with sort
status: proposed, for discussion. In part since 2026-12-09, in the browser: the pages' Filter panel (`@omnibuilder/pages` 0.10–0.12) has a quick search, chips for a choice, and More (any field, an operator, a value), kept in the address, over the data the page read. This paper's server-side search, its query syntax and sort are not built
date: 2026-10-20
---

# List search, by field, with sort

A list page's search box works like GitHub's: words search the list's text; `field:value` searches one field; `sort:` orders the list. Each qualifier, once typed, becomes a **token** in the box (*Status: open ×*), and the box offers, as you type, the fields there are and the values a field takes. Everything it knows comes from the **design** (the list's entity: its attributes, their types and values, its states, its references), so no page writes its own search, and an unknown field is an error, not an empty list. The same query runs on the MDE runtime (JSON or PostgreSQL) and in a NestJS application.

## 1. The query

| Typed | Means |
|---|---|
| `laptop request` | free text: every word is in one of the list's searchable fields or its label |
| `"new laptop"` | a phrase |
| `status:open` | one field equals the value; an enum or a state checks the value is one of its values |
| `type:Complaint,Feedback` | any of these values |
| `owner:"Ana Lima"` | a reference, by the related record's label (its id works too) |
| `start:>=2026-01-01`, `percent:<50` | a comparison, for numbers and dates (`>`, `>=`, `<`, `<=`) |
| `start:2026-01-01..2026-03-31` | a range, both ends included |
| `-status:closed` | not |
| `has:owner`, `no:owner` | filled, empty |
| `sort:start-desc` | the order: a field, `-asc` (the default) or `-desc`; several `sort:` in turn (`sort:status sort:start-desc`) |

- **A field is named in business words:** by its title, as one word (*Start date* is `start-date`, and `start` when no other field starts so), or by its design name. Case does not matter.
- **Values are checked:** `status:opne` is refused with the values there are; a date or a number that is not one is refused; the box shows the error under the token, and the list stays as it was.
- Qualifiers and words combine with *and*; a qualifier given twice for one field is *or* (`status:open status:pending`), as `,` is.
- With no `sort:`, the list's order is the design's (the page's, else the entity's label).

## 2. The box

```
┌──────────────────────────────────────────────────────────────────────────┐
│ 🔍 [Status: open ×] [Owner: Ana Lima ×] [Sort: Start date ↓ ×] laptop▏   │
└──────────────────────────────────────────────────────────────────────────┘
   Fields:  Title · Status · Owner · Start date · Type
```

- **Tokens.** A qualifier becomes a token when it is complete (on a space, on Enter, or on picking a suggestion): its field's title, its value as shown (a reference's label, a state's title), `×` to remove it. Clicking a token edits it; Backspace at the start of the text removes the last one. A refused qualifier stays text, underlined, with the reason.
- **Suggestions, from the design.** An empty box offers the fields. `sta` offers *Status*, *Start date*. `status:` offers the enum's or the states' values; `owner:` offers matching records by label (from the API, as you type); `start:` offers `>=`, `<`, a date picker; `sort:` offers the fields that can be ordered, each with ↑ ↓.
- **The URL holds the query** (`?q=status:open sort:start-desc`): a search can be bookmarked, shared, and Back undoes the last change.
- **Keyboard first:** ↑ ↓ through suggestions, Tab or Enter to take one, Esc to close them.

## 3. Where it runs

The list asks the server, which searches the whole entity, not the page in hand:

- **`GET /api/<Entity>?q=<query>`** (and `&limit=&offset=`): the records matching, in order, each with its labels, as a list answers now. A query that does not hold is `400` with where it fails (`{ error, at, field, expected }`), which the box shows.
- **`GET /search/<Entity>/fields`**: what the box offers: each field's name, title, kind (text, number, date, enum, state, reference, boolean), its values, whether it can be sorted.
- **Only what you may see:** the caller's read restriction (own-records-only) applies first, as on any list.
- **On JSON**, the query is evaluated on the records; **on PostgreSQL**, it is one `SELECT … WHERE … ORDER BY … LIMIT`, with every value a parameter; a reference's label is matched through the referenced table.

## 4. The package: `@omnibuilder/search`

Like `@omnibuilder/help`: one core with no framework, an adapter per server, a client.

| Part | What it is |
|---|---|
| `QueryParser` | the text to tokens (words, phrases, qualifiers, `-`, `sort:`), with each token's place in the text |
| `SearchFields` | an entity's fields as the box and the query name them, from the design |
| `Query` | the tokens checked against the fields: conditions and an order, or the problems |
| `RecordMatcher` | evaluates a `Query` on records (the JSON store, and any list in memory) |
| `SqlQuery` | a `Query` as a parameterized `WHERE` and `ORDER BY` for an entity's table and columns (the design's storage) |
| `/nest` | `SearchModule`: `?q=` on a NestJS application's list routes, through its repositories |
| `/react` | `<SearchBox entity="WorkItem" value={q} onChange={…} />`: the tokens, the suggestions, the URL |

## 5. The Method

- **[search](https://github.com/AI-MDE/mde/blob/main/method/optional-features/behavior/search.md)** grows qualifiers and sort: parameters `fields` (the searchable ones, for free text; all text fields by default), `qualifiers` (the fields a qualifier may name; all by default) and `sortable`; promises `qualifier-matches`, `unknown-field-refused`, `value-checked`, `sorts`, `in-scope-only` (kept), `shareable-url`.
- **The page set:** a list page that applies search says so; its design's page gets `search` (the qualifiers it offers first, its default order).
- **The stacks:** `mde-runtime` realizes it (`?q=` on its list routes); `nest-carbon` with `SearchModule` and the box over Carbon's data table.
- **Online help** lists a list page's search fields under its section, from the same design.

## 6. Open

1. **Field names:** by title as one word (proposed), by design name, or both?
2. **Free text:** every word must match (proposed, as GitHub), or any word?
3. **Counts in suggestions** (`status:` showing *open (12)*): useful, but a query per suggestion; later?
4. **Saved searches** (GitHub's saved filters): later.

## 7. Order of work

1. The Method: `search`'s qualifiers and sort; the page set's and the design's `search`.
2. `@omnibuilder/search`: the parser, the fields, the query, the matcher, and their tests.
3. The runtime: `?q=` on `/api/<Entity>`, on JSON and as SQL on PostgreSQL; `/search/<Entity>/fields`.
4. The React box: tokens, suggestions, the URL.
5. The NestJS module.
6. HR-Prototypex's lists use the box (the app agent).
