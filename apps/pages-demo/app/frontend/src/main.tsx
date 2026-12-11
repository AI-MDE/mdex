// The application's pages, drawn by the framework (@omnibuilder/pages) from the runtime's model: a profile page for each
// root entity (its list, the chosen record, the records that belong to it), the actions each role may run. Pages of its
// own go in <RuntimeApp pages={{ ... }} />, by id, over the profiles; panel types of its own are registered first
// (extensions/: a Kanban board and a Gantt chart). With no logins, ?role=<role> names who is acting.
import { createRoot } from "react-dom/client";
import { RuntimeApp } from "@omnibuilder/pages/react";
import "@omnibuilder/pages/page.css";
import { register, pages } from "./extensions/index.ts";

register();
createRoot(document.getElementById("root")!).render(<RuntimeApp pages={pages} />);
