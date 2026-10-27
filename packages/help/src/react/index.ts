// The React client: `useHelp(path)` and `<HelpPanel path={…} />`, the help beside the page.
export { useHelp } from "./useHelp.ts";
export type { HelpState, UseHelpOptions } from "./useHelp.ts";
export { HelpPanel } from "./HelpPanel.ts";
export type { HelpPanelProps } from "./HelpPanel.ts";
// The help's shapes, for a page that loads it itself: from here, so a browser bundle never reaches the server-side core.
export type { PageHelp, HelpAction, HelpField, HelpRule, HelpLink, GuideSection } from "../types.ts";
