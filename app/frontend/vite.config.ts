import {defineConfig,loadEnv,type Plugin} from 'vite';import react from '@vitejs/plugin-react';import path from 'node:path';import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../..');
// In development, the pages' data source (frontend/src/data.ts) as .env says, the same config.json the
// built application's server gives: the backend at API_BASE, or the MDE runtime.
const dataSource=(e:Record<string,string>):Plugin=>({name:'hrproto-data-source',configureServer(server){server.middlewares.use(e.BASE_PATH+'config.json',(_req,res)=>{
 const body=e.SERVER_SOURCE==='runtime'?{source:'runtime',runtime:e.MDE_RUNTIME_URL||`http://127.0.0.1:${e.MDE_RUNTIME_PORT||3092}`,project:e.MDE_PROJECT||root}:{source:'api',api:e.API_BASE};
 res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));});}});
export default defineConfig(({mode})=>{const e={...loadEnv(mode,root,''),...process.env} as Record<string,string>;if(!e.BASE_PATH||!e.API_BASE)throw new Error('Configure BASE_PATH and API_BASE in project-root .env');return {root:dir,envDir:root,plugins:[react(),dataSource(e)],base:e.BASE_PATH,server:{host:e.HOST,port:Number(e.WEB_PORT),strictPort:true,proxy:{[e.API_BASE]:{target:`http://${e.HOST}:${e.API_PORT}`}}},build:{outDir:'dist'}};});
