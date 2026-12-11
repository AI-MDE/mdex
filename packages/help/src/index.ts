// @omnibuilder/help: online help, the application's user guide beside the page it is about, with what
// the design says of that page for the caller (docs/online-help.md). The core, with no framework;
// `/node` serves it on node:http (the MDE runtime), `/nest` in a NestJS application, `/react` is the panel.
export { HelpService, HELP_FILES } from "./HelpService.ts";
export type { HelpServiceOptions } from "./HelpService.ts";
export { PageCatalog } from "./PageCatalog.ts";
export { UserGuide } from "./UserGuide.ts";
export { MarkdownRenderer } from "./MarkdownRenderer.ts";
export { DesignFiles } from "./DesignFiles.ts";
export { AuthorizationGrants, PageAccess } from "./AuthorizationGrants.ts";
export type { Caller, PageHelp, HelpAction, HelpField, HelpRule, HelpLink, GuideSection, Grants, DesignParts } from "./types.ts";
