import {defineConfig,loadEnv,type Plugin} from 'vite';import react from '@vitejs/plugin-react';import path from 'node:path';import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../..');
// In development, the pages' data source (frontend/src/data.ts), the same config.json the pages' server
// gives: the MDE runtime, at MDE_RUNTIME_URL (else its own port, MDE_RUNTIME_PORT, default 3092).
const dataSource=(e:Record<string,string>):Plugin=>({name:'hrproto-data-source',configureServer(server){server.middlewares.use(e.BASE_PATH+'config.json',(_req,res)=>{
 const body={source:'runtime',runtime:e.MDE_RUNTIME_URL||`http://127.0.0.1:${e.MDE_RUNTIME_PORT||3092}`,project:e.MDE_PROJECT||root};
 res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));});}});
export default defineConfig(({mode})=>{const e={...loadEnv(mode,root,''),...process.env} as Record<string,string>;if(!e.BASE_PATH)throw new Error('Configure BASE_PATH in project-root .env');return {root:dir,envDir:root,plugins:[react(),dataSource(e)],base:e.BASE_PATH,resolve:{dedupe:['react','react-dom']},server:{host:e.HOST,port:Number(e.WEB_PORT),strictPort:true},build:{outDir:'dist'}};});
