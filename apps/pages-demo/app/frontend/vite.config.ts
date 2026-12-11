import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The runtime serves these pages on its own port, through Vite in development (one origin: no proxy).
export default defineConfig({
  plugins: [react()],
  // One React, the application's, for the framework's pages too.
  resolve: { dedupe: ["react", "react-dom"] },
  // @omnibuilder/pages is linked from the framework's repository, outside this folder.
  server: { fs: { allow: [searchForWorkspaceRoot(here("../..")), here("../../../../packages/pages/")] } },
});
