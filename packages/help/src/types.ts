// What the help is made of, and what it answers (docs/online-help.md §2).

/** Who is asking: their roles; `all` when nothing is withheld (the system, the Workbench). None: no login. */
export type Caller = { roles: string[]; all?: boolean } | null;

/** One action the caller may take on the page: the design's `Entity.operation`, by its title. */
export type HelpAction = { action: string; title: string; description?: string };

/** One field the page shows or takes, as the design describes it. */
export type HelpField = { name: string; title: string; description?: string; values?: string[]; required: boolean };

/** One rule that may refuse what the page does: its statement, and the message the user sees. */
export type HelpRule = { id: string; title: string; statement?: string; message?: string };

/** A page the page links to. */
export type HelpLink = { page: string; title: string; route?: string };

/** The page's section of the user guide, as written: Markdown, and that Markdown as HTML. */
export type GuideSection = { anchor: string; title: string; markdown: string; html: string };

/** A page's help: its section of the user guide, then what the design says of it, for this caller. */
export type PageHelp = {
  page: string; title: string; route?: string;
  guide: GuideSection | null;
  actions: HelpAction[]; fields: HelpField[]; rules: HelpRule[]; links: HelpLink[];
};

/** Whether the caller may run an operation (the Authorization's grant). */
export type Grants = (caller: Caller, entity: string, operation: string) => boolean;

type Rec = Record<string, any>;

/**
 * The design's parts the help reads, as the design's JSON has them (each capability's
 * specs/design/capabilities/<capability>/design.json): its pages, its entities (attributes,
 * relationships, operations and the rules each enforces) and its rules, by name or id.
 */
export type DesignParts = { pages: Map<string, Rec>; entities: Map<string, Rec>; rules: Map<string, Rec> };
