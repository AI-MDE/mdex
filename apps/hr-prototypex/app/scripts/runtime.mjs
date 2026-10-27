import fs from 'node:fs';import path from 'node:path';import net from 'node:net';import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {config,appDir,root,evidence,writeJson} from './config.mjs';import {create,migrate,seed} from './database.mjs';
// What runs: the application, as one process on one port: the MDE runtime (scripts/runtime-server.mjs)
// serves its API, its own routes (backend/app.ts) and its pages (frontend/, through Vite in
// development), and holds the records: in app/data/data.json, or in PostgreSQL (MDE_PERSISTENCE=postgres).
const statePath=path.join(appDir,'logs/run.json'),entry=path.join(appDir,'scripts/runtime-server.mjs');
// Stops one recorded process, only when its command line is still the one recorded (`marker`).
function stopOne(log,pid,marker){let command='';try{command=process.platform==='win32'?execFileSync('powershell.exe',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(pid)}").CommandLine`],{encoding:'utf8',windowsHide:true}).trim():fs.readFileSync(`/proc/${pid}/cmdline`,'utf8').replace(/\0/g,' ');}catch{}
 if(command&&command.toLowerCase().includes(marker.toLowerCase())){log(`Stopping HR-Prototype process ${pid}`);if(process.platform==='win32'){const r=spawnSync('taskkill',['/PID',String(pid),'/T','/F'],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw new Error('Could not stop recorded HR-Prototype process.');}else process.kill(pid,'SIGTERM');}
 else if(command)throw new Error('Recorded PID belongs to another process; refusing to stop it.');}
// What a previous start left running: this one process, or, from before one port, its two.
async function stop(log){if(!fs.existsSync(statePath))return;const s=JSON.parse(fs.readFileSync(statePath,'utf8'));
 stopOne(log,s.pid,s.entry||entry);if(s.runtime)stopOne(log,s.runtime.pid,s.runtime.marker);fs.unlinkSync(statePath);}
function free(){return new Promise(resolve=>{const s=net.createServer();s.once('error',()=>resolve(false));s.listen(config.port,config.host,()=>s.close(()=>resolve(true)));});}
// The port, once the previous run (just stopped) has let it go; still taken after that: another process, left alone.
async function available(){for(let i=0;i<20;i++){if(await free())return;await new Promise(r=>setTimeout(r,250));}throw new Error(`Port ${config.port} on ${config.host} is occupied by another process; it was left alone.`);}
// Healthy: the runtime answers for this project, and the pages answer at their base.
export async function health(){
 const origin=`http://${config.host}:${config.port}`;let runtime='unhealthy',detail={};
 try{const r=await fetch(origin+'/health',{signal:AbortSignal.timeout(2000)});detail=await r.json();if(r.ok&&detail.status==='healthy'&&path.resolve(detail.project).toLowerCase()===root.toLowerCase())runtime='healthy';}catch{}
 const data={application:'HR-Prototype',status:runtime,url:config.url,dependencies:{runtime:{status:runtime,url:origin,...detail}}};
 if(runtime!=='healthy')throw new Error('HR-Prototype health failed: the MDE runtime at '+origin+' did not answer; inspect app/logs/runtime-server.log. '+JSON.stringify(data));
 const page=await fetch(config.url,{signal:AbortSignal.timeout(10000)});if(!page.ok)throw new Error(`The pages did not answer at ${config.url} (${page.status}).`);
 return data;
}
const action=process.argv[2];const logPath=path.join(evidence,'tests/logs',action+'.log');fs.mkdirSync(path.dirname(logPath),{recursive:true});fs.writeFileSync(logPath,`HR-Prototype ${action} ${new Date().toISOString()}\n`);
const log=s=>{console.log(s);fs.appendFileSync(logPath,s+'\n');};
try{
 if(action==='stop')await stop(log);
 else if(action==='health')log(JSON.stringify(await health()));
 else if(action==='start'){
  await stop(log);await available();
  if(config.postgres){log('Records in PostgreSQL: creating the database if absent, applying migrations and loading the fictional seed.');await create();await migrate();await seed();}
  // One process: its output to app/logs/runtime-server.log, its requests to app/logs/runtime.log.
  fs.mkdirSync(path.join(appDir,'logs'),{recursive:true});const out=fs.openSync(path.join(appDir,'logs/runtime-server.log'),'a');
  const child=spawn(process.execPath,[entry],{cwd:root,env:process.env,stdio:['ignore',out,out],detached:true,windowsHide:true});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();fs.closeSync(out);
  writeJson(statePath,{pid:child.pid,entry,startedAt:new Date().toISOString(),url:config.url});
  log(`Started HR-Prototype on port ${config.port}: its API, its pages and its records (app/logs/runtime.log).`);
  let ok=false;for(let i=0;i<60;i++){try{log(JSON.stringify(await health()));ok=true;break;}catch{await new Promise(r=>setTimeout(r,500));}}
  if(!ok){await stop(log);throw new Error('HR-Prototype did not become healthy; inspect app/logs/runtime-server.log.');}log(`Ready: ${config.url}`);
 }else throw new Error('Unknown runtime action.');
 log('exit 0');
}catch(e){log('Failed: '+e.message);log('exit 1');process.exitCode=1;}
