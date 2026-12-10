// Runtime import boundary: the Share component's server half (notes, messages, shares; mde
// specs/design/framework/share-component.md). The HTTP layer serves it (src/http/ShareRoutes.ts).
export { ShareComponent } from "./ShareComponent.ts";
export { ShareSettings } from "./ShareSettings.ts";
export { ShareFeature } from "./ShareFeature.ts";
export { ThreadStatus } from "./ThreadStatus.ts";
export { MessageBox } from "./MessageBox.ts";
export { Annotations, ANNOTATIONS, AGENT } from "./Annotations.ts";
export { Messages, MESSAGES } from "./Messages.ts";
export { People } from "./People.ts";
export { Screenshots } from "./Screenshots.ts";
export { AgentNotes } from "./AgentNotes.ts";
export type { Thread, ThreadComment, ElementAnchor, Message, MessageAbout, Recipient, Person } from "./types.ts";
