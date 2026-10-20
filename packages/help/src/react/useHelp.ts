// `useHelp(path)`: the help of the page at `path` (the current route), from the application's server
// (the MDE runtime, or a NestJS application with HelpModule), asked again whenever the path changes.
// No help there (404) is `help: null`, never an error. An application whose pages reach their server
// through one data-access module gives `load` (its function for `/help/route?path=`), and the hook
// calls that instead of fetching.
import { useEffect, useState } from "react";
import type { PageHelp } from "../types.ts";

export type HelpState = { help: PageHelp | null; loading: boolean; error: string | null };

export type UseHelpOptions = {
  /** The server's address; the page's own origin by default. */
  baseUrl?: string;
  /** Extra headers (the role header, with AUTH_MODE=none; the project, on the Workbench). */
  headers?: Record<string, string>;
  /** Sent with the session cookie (on by default). */
  credentials?: RequestCredentials;
  /** The application's own way to ask for a page's help (null: none there); replaces the fetch. */
  load?: (path: string) => Promise<PageHelp | null>;
};

export function useHelp(path: string, { baseUrl = "", headers, credentials = "include", load }: UseHelpOptions = {}): HelpState {
  const [state, setState] = useState<HelpState>({ help: null, loading: true, error: null });
  const headerKey = JSON.stringify(headers ?? {});
  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    (load ? load(path) : fetch(`${baseUrl}/help/route?path=${encodeURIComponent(path)}`, { headers, credentials })
      .then(async (r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`help: ${r.status}`);
        return (await r.json()) as PageHelp;
      }))
      .then((help) => { if (current) setState({ help, loading: false, error: null }); })
      .catch((e: Error) => { if (current) setState({ help: null, loading: false, error: e.message }); });
    return () => { current = false; };
  }, [path, baseUrl, headerKey, credentials, load]);
  return state;
}
