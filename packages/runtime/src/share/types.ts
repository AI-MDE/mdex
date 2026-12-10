// The Share component's data (mde specs/design/framework/share-component.md): a note thread and its comments, a
// message and its recipients, as the runtime keeps them (Store documents `annotations` and `messages`) and answers them.

/** Who wrote a comment or sent a message: a user's id and name, as they were then. */
export type Person = { id: string; name: string };

/** The element a thread is on, found again in this order: its `id`, its `data-testid`, its DOM path. */
export type ElementAnchor = { id?: string; testid?: string; path?: string; text?: string; tag?: string };

/** One comment of a thread: the first is the thread's own text, the others are replies. `n` numbers them, never reused. */
export type ThreadComment = { n: number; author: Person; text: string; createdAt: string; updatedAt?: string; correlationId?: string };

/** A thread handed to the project's AI: the Workbench note it became, and when its answer came back as a reply. */
export type AgentHandOff = { noteId: string; sentAt: string; answeredAt?: string };

/** A note thread: on a page, an element of it, or a record; private to its author or shared; open or resolved. */
export type Thread = {
  id: string;
  page?: string;
  entity?: string;
  recordId?: string;
  element: ElementAnchor | null;
  shared: boolean;
  status: string;
  author: Person;
  /** The screenshot's file name under the application's data folder, when one was taken. */
  screenshot: string | null;
  agent?: AgentHandOff;
  createdAt: string;
  updatedAt: string;
  correlationId?: string;
  comments: ThreadComment[];
};

/** What a message is about: a record, or a page (its address). */
export type MessageAbout = { entity: string; id: string } | { page: string };

/** One recipient of a message, and when they read it. */
export type Recipient = Person & { readAt: string | null };

/** A message; a share is a message with its link. Never edited once sent. */
export type Message = {
  id: string;
  from: Person;
  to: Recipient[];
  text: string;
  about?: MessageAbout;
  link?: string;
  sentAt: string;
  correlationId?: string;
};
