import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPagesStore, pagesRoutes } from './src/server/pages-store.js';

const here = p => fileURLToPath(new URL(p, import.meta.url));
// The sample's pages, served and saved by the dev server (src/server/pages-store.js); PAGES_SAVED_DIR for tests.
const pages = {
    name: 'pages-api',
    configureServer(server) {
        const store = createPagesStore({
            pagesDir: here('./samples/hrdemo/pages'),
            savedDir: process.env.PAGES_SAVED_DIR ?? here('./samples/hrdemo/saved'),
            model: JSON.parse(fs.readFileSync(here('./samples/hrdemo/model.json'), 'utf8')),
        });
        server.middlewares.use(pagesRoutes(store));
    },
};
export default defineConfig({
    root: 'web', plugins: [react(), pages],
    server: { port: 5181, strictPort: true, fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3001' } },
});
