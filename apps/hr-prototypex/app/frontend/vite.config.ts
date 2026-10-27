import {defineConfig,loadEnv} from 'vite';import react from '@vitejs/plugin-react';import path from 'node:path';import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../..');
// The pages, served by the MDE runtime on its one port (mdex docs/start-without-building.md): in
// development it runs Vite inside itself (hot reload); built, it serves dist/. The pages call their
// own origin, so there is no runtime address to give them. BASE_PATH is where they live.
// `dedupe`: the help panel (@ai-mde/help, linked from the mdex packages) uses this application's React.
export default defineConfig(({mode})=>{const e={...loadEnv(mode,root,''),...process.env} as Record<string,string>;if(!e.BASE_PATH)throw new Error('Configure BASE_PATH in project-root .env');return {root:dir,envDir:root,plugins:[react()],base:e.BASE_PATH,resolve:{dedupe:['react','react-dom']},build:{outDir:'dist'}};});
