// The application, on its one port: the MDE runtime serves its API, its own routes (backend/app.ts)
// and its pages (frontend/, through Vite in development).
import {startRuntime} from '@ai-mde/runtime/server';
import {root,config} from './config.mjs';
await startRuntime({project:root,port:config.port,host:config.host});
