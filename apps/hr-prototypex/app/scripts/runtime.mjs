import fs from 'node:fs';import path from 'node:path';import net from 'node:net';import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {config,appDir,root,evidence,writeJson,runtimeSource} from './config.mjs';import {create,migrate,seed} from './database.mjs';
// What runs: the pages' web server (scripts/web.mjs) and the application's MDE runtime (mde runtime),
// which holds the records: in app/data/data.json, or in PostgreSQL (MDE_PERSISTENCE=postgres).
const statePath=path.join(appDir,'logs/run.json'),entry=path.join(appDir,'scripts/web.mjs');
// Stops one recorded process, only when its command line is still the one recorded (`marker`).
function stopOne(log,pid,marker){let command='';try{command=process.platform==='win32'?execFileSync('powershell.exe',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(pid)}").CommandLine`],{encoding:'utf8',windowsHide:true}):fs.readFileSync(`/proc/${Number(pid)}/cmdline`,'utf8');}catch{}
 if(command&&command.toLowerCase().includes(marker.toLowerCase())){log(`Stopping HR-Prototype process ${pid}`);if(process.platform==='win32'){const r=spawnSync('taskkill',['/PID',String(pid),'/T','/F'],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw new Error('Could not stop recorded HR-Prototype process.');}else process.kill(pid,'SIGTERM');}
 else if(command)throw new Error('Recorded PID belongs to another process; refusing to stop it.');
}
async function stop(log){if(!fs.existsSync(statePath))return;const s=JSON.parse(fs.readFileSync(statePath,'utf8'));
 stopOne(log,s.pid,s.entry||entry);if(s.runtime)stopOne(log,s.runtime.pid,s.runtime.marker);
 fs.unlinkSync(statePath);
}
function available(){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',()=>reject(new Error(`Port ${config.port} on ${config.host} is occupied by another process; it was left alone.`)));s.listen(config.port,config.host,()=>s.close(resolve));});}
export async function health(){
  const page=await fetch(`http://${config.host}:${config.port}${config.base}config.json`,{signal:AbortSignal.timeout(4000)});if(!page.ok)throw new Error('The web server of the pages did not answer.');
  const s=runtimeSource();let runtime='unhealthy',detail={};
  try{const r=await fetch(s.runtime.replace(/\/$/,'')+'/health',{signal:AbortSignal.timeout(2000)});detail=await r.json();if(r.ok&&detail.status==='healthy'&&path.resolve(detail.project).toLowerCase()===root.toLowerCase())runtime='healthy';}catch{}
  const data={application:'HR-Prototype',status:runtime,source:'runtime',dependencies:{runtime:{status:runtime,url:s.runtime,...detail}}};
  if(runtime!=='healthy')throw new Error('HR-Prototype health failed: the MDE runtime at '+s.runtime+' did not answer; inspect app/logs/runtime-server.log. '+JSON.stringify(data));
  return data;
}
const action=process.argv[2];const logPath=path.join(evidence,'tests/logs',action+'.log');fs.mkdirSync(path.dirname(logPath),{recursive:true});fs.writeFileSync(logPath,`HR-Prototype ${action} ${new Date().toISOString()}\n`);
const log=s=>{console.log(s);fs.appendFileSync(logPath,s+'\n');};
try{
 if(action==='stop')await stop(log);
 else if(action==='health')log(JSON.stringify(await health()));
 else if(action==='start'){
  await stop(log);await available();
  if(!fs.existsSync(path.join(appDir,'frontend/dist/index.html'))){const r=spawnSync(process.execPath,[path.join(appDir,'scripts/build.mjs')],{cwd:appDir,stdio:'inherit',windowsHide:true});if(r.status!==0)throw new Error('Build failed.');}
  if(config.postgres){log('Records in PostgreSQL: creating the database if absent, applying migrations and loading the fictional seed.');await create();await migrate();await seed();}
  log(`Data from the MDE runtime at ${runtimeSource().runtime} (its log: app/logs/runtime.log).`);
  fs.mkdirSync(path.join(appDir,'logs'),{recursive:true});const out=fs.openSync(path.join(appDir,'logs/web.log'),'a');const child=spawn(process.execPath,[entry],{cwd:appDir,env:process.env,stdio:['ignore',out,out],detached:true,windowsHide:true});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();fs.closeSync(out);
  // On the runtime: the application's own MDE runtime too (`mde runtime`), on its port, beside the
  // pages' server. Its output goes to app/logs/runtime-server.log; its requests to app/logs/runtime.log.
  let runtimeProcess;
  {const port=new URL(runtimeSource().runtime).port||'3092';const rout=fs.openSync(path.join(appDir,'logs/runtime-server.log'),'a');
   const runtimeEntry=path.join(appDir,'scripts/runtime-server.mjs');
   const r=spawn(process.execPath,[runtimeEntry],{cwd:root,env:process.env,stdio:['ignore',rout,rout],detached:true,windowsHide:true});
   await new Promise((resolve,reject)=>{r.once('spawn',resolve);r.once('error',reject);});r.unref();fs.closeSync(rout);runtimeProcess={pid:r.pid,marker:runtimeEntry,port};log(`Started the MDE runtime on port ${port}.`);}
  writeJson(statePath,{pid:child.pid,entry,...(runtimeProcess?{runtime:runtimeProcess}:{}),startedAt:new Date().toISOString(),url:config.url});
  let ok=false;for(let i=0;i<40;i++){try{log(JSON.stringify(await health()));ok=true;break;}catch{await new Promise(r=>setTimeout(r,500));}}
  if(!ok){await stop(log);throw new Error('Server did not become healthy; inspect app/logs/server.log.');}log(`Ready: ${config.url}`);
 }else throw new Error('Unknown runtime action.');
 log('exit 0');
}catch(e){log('Failed: '+e.message);log('exit 1');process.exitCode=1;}
