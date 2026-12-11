declare module "@omnibuilder/pages/react" {
  import type { JSX, ComponentType } from "react";
  /** The application drawn from the runtime's model; pages of its own by id; headers when there are no logins. */
  export function RuntimeApp(props: { origin?: string; headers?: Record<string, string>; pages?: Record<string, unknown> }): JSX.Element;
  /** A panel type an application adds (mde specs/design/framework/pages-extensions.md). */
  export type PanelType = {
    type: string; title?: string; rows?: boolean; replaces?: boolean;
    /** What its spec says beyond every panel's: the designer offers them, the page check checks them. */
    options?: { name: string; title?: string; kind: "field"; accepts?: string[]; required?: boolean; hint?: string }[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Component: ComponentType<any>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    check?: (spec: any, entity: any, model: any) => string[];
  };
  /** The framework's registry of panel types (and, later, controls, templates and add-ons). */
  export class Extensions {
    static shared: Extensions;
    add(extension: { panels?: PanelType[] }): Extensions;
    panelTypes(): string[];
    panel(type: string): PanelType | undefined;
  }
}
declare module "@omnibuilder/pages/page.css";
