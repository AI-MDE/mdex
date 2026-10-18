import {startRuntime} from '@ai-mde/runtime/server';
import {root,runtimeSource,config} from './config.mjs';
await startRuntime({project:root,port:Number(new URL(runtimeSource().runtime).port),host:config.host});
