declare module "@omnibuilder/pages/react" {
  import type { JSX } from "react";
  /** The application drawn from the runtime's model; pages of its own by id; headers when there are no logins. */
  export function RuntimeApp(props: { origin?: string; headers?: Record<string, string>; pages?: Record<string, unknown> }): JSX.Element;
}
declare module "@omnibuilder/pages/page.css";
