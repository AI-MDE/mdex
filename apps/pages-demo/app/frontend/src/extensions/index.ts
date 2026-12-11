// This application's extension to the framework (mde specs/design/framework/pages-extensions.md): two panel types the
// framework doesn't have, and its own pages that use them with the framework's extended Filter panel. Registered once,
// before the application is drawn (main.tsx).
import { Extensions } from "@omnibuilder/pages/react";
import { Board } from "./Board.tsx";
import { Gantt } from "./Gantt.tsx";
import "./extensions.css";

export { pages } from "./pages.ts";

/** The panel types, in the framework's registry: the page check and the designer know them from here on. `replaces`:
 *  registering again (Vite reloading this module) replaces them rather than being refused. */
export function register() {
  Extensions.shared.add({
    panels: [
      {
        type: "Board", title: "Board (records in lanes, a Kanban)", Component: Board, replaces: true,
        options: [{ name: "lane", title: "Lanes by", kind: "field", accepts: ["badge", "link"], required: true, hint: "A status or a choice: one lane per value" }],
      },
      {
        type: "Gantt", title: "Gantt (records on a time line)", Component: Gantt, replaces: true,
        options: [
          { name: "start", title: "Starts", kind: "field", accepts: ["date"], required: true },
          { name: "end", title: "Ends", kind: "field", accepts: ["date"], hint: "None: each bar is one day" },
          { name: "group", title: "Rows grouped by", kind: "field", accepts: ["badge", "link"] },
        ],
      },
    ],
  });
}
