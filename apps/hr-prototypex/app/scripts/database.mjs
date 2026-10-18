import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import pg from 'pg';import {config,appDir,root,evidence,writeJson} from './config.mjs';
function docker(args,opts={}){const r=spawnSync('docker',args,{encoding:'utf8',windowsHide:true,...opts});if(r.status!==0)throw new Error(r.stderr||r.error?.message||'Docker command failed');return r.stdout.trim();}
export async function ensureServer(){
 if(process.env.DB_MODE!=='docker')return;
 const name=process.env.DB_CONTAINER,volume=process.env.DB_VOLUME;
 if(!name||!volume)throw new Error('Configure DB_CONTAINER and DB_VOLUME.');
 const found=spawnSync('docker',['inspect',name],{encoding:'utf8',windowsHide:true});
 if(found.status===0){const d=JSON.parse(found.stdout)[0];if(d.Config.Labels?.['hrproto.workspace']!==root)throw new Error('Database container belongs to a different workspace.');if(!d.State.Running)docker(['start',name]);}
 else {docker(['run','-d','--name',name,'--label',`hrproto.workspace=${root}`,'-p',`${config.db.host}:${config.db.port}:5432`,'-e','POSTGRES_USER','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB','-v',`${volume}:/var/lib/postgresql/data`,'postgres:17-alpine'],{env:{...process.env,POSTGRES_USER:config.db.user,POSTGRES_PASSWORD:config.db.password,POSTGRES_DB:'postgres'}});}
 for(let i=0;i<60;i++){const c=new pg.Client({...config.db,database:'postgres'});try{await c.connect();await c.end();return;}catch{await c.end().catch(()=>{});await new Promise(r=>setTimeout(r,500));}}
 throw new Error(`Database unavailable at ${config.db.host}:${config.db.port}, database ${config.db.database}`);
}
const identifier=value=>'"'+value.replaceAll('"','""')+'"';
const literal=value=>"E'"+value.replaceAll('\\','\\\\').replaceAll("'","''")+"'";
export async function create(){
 await ensureServer();
 const external=process.env.DB_MODE!=='docker';
 const adminUser=external?process.env.DB_ADMIN_USER:'',adminPassword=external?process.env.DB_ADMIN_PASSWORD:'';
 if(Boolean(adminUser)!==Boolean(adminPassword))throw new Error('Set both DB_ADMIN_USER and DB_ADMIN_PASSWORD, or leave both empty.');
 const c=new pg.Client({...config.db,database:'postgres',...(adminUser?{user:adminUser,password:adminPassword}:{})});
 try{
  await c.connect();
  if(adminUser&&!(await c.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[config.db.user])).rowCount){
   await c.query(`CREATE ROLE ${identifier(config.db.user)} LOGIN CREATEDB PASSWORD ${literal(config.db.password)}`);
  }
  if(!(await c.query('SELECT 1 FROM pg_database WHERE datname=$1',[config.db.database])).rowCount){
   await c.query(`CREATE DATABASE ${identifier(config.db.database)} OWNER ${identifier(config.db.user)}`);
  }
 }catch(e){
  if(external&&!adminUser&&['28P01','28000'].includes(e.code))throw new Error(`Database login failed. If the configured login is missing, set DB_ADMIN_USER and DB_ADMIN_PASSWORD for db:create, or have an administrator run: CREATE ROLE ${identifier(config.db.user)} LOGIN CREATEDB PASSWORD '<DB_PASSWORD from the private .env>'; Existing logins are never changed. Verify the configured password if the login already exists.`);
  // PostgreSQL diagnostics must not print a password-bearing CREATE ROLE statement.
  if(adminUser)throw new Error(`Database provisioning failed (${e.code||'connection error'}). Check administrator access and the configured database/login; existing credentials were not changed.`);
  throw e;
 }finally{await c.end().catch(()=>{});}
}
async function logged(name,fn){const file=path.join(evidence,'tests/logs',name+'.log');fs.mkdirSync(path.dirname(file),{recursive:true});let lines=[`${name} HR-Prototype ${new Date().toISOString()}`];try{await fn(s=>lines.push(s));lines.push('exit 0');}catch(e){lines.push('Failed: '+e.message,'exit 1');throw e;}finally{fs.writeFileSync(file,lines.join('\n')+'\n');}}
export async function migrate(){return logged('migrate',async log=>{const c=new pg.Client(config.db);await c.connect();try{await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');for(const file of fs.readdirSync(path.join(appDir,'migrations')).sort()){if(!(await c.query('SELECT 1 FROM schema_migrations WHERE name=$1',[file])).rowCount){await c.query('BEGIN');try{await c.query(fs.readFileSync(path.join(appDir,'migrations',file),'utf8'));await c.query('INSERT INTO schema_migrations(name) VALUES($1)',[file]);await c.query('COMMIT');log('Applied '+file);}catch(e){await c.query('ROLLBACK');throw e;}}else log('Already applied '+file);}}finally{await c.end();}});}
export async function seed(){return logged('seed',async log=>{const data=JSON.parse(fs.readFileSync(path.join(appDir,'data/seed.json'),'utf8'));const {model,snake}=await import('../dist/shared/model.js');const c=new pg.Client(config.db);await c.connect();const counts={};try{await c.query('BEGIN');for(const entity of ['Employee','Client','Project','PerformanceReview','ProjectAssignment','ClientContact']){let count=0;for(const row of data[entity]){const keys=Object.keys(row);const r=await c.query(`INSERT INTO ${model[entity].table} (${keys.map(snake).join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')}) ON CONFLICT DO NOTHING`,keys.map(k=>row[k]));count+=r.rowCount;}counts[entity]=(await c.query(`SELECT count(*)::int n FROM ${model[entity].table} WHERE id=ANY($1::uuid[])`,[data[entity].map(r=>r.id)])).rows[0].n;log(`${entity}: inserted ${count}, existing seed records preserved`);}await c.query('COMMIT');writeJson(path.join(evidence,'built/seed.json'),{producedAt:new Date().toISOString(),entities:counts});}catch(e){await c.query('ROLLBACK');throw e;}finally{await c.end();}});}
export async function reset(){if(process.env.HRPROTO_RESET_CONFIRM!==config.db.database)throw new Error('Explicit reset requires HRPROTO_RESET_CONFIRM equal to DB_NAME. Stop the application first.');if(process.env.DB_MODE!=='docker')throw new Error('Reset is restricted to the project-owned demo container.');await ensureServer();const c=new pg.Client({...config.db,database:'postgres'});await c.connect();try{await c.query(`DROP DATABASE IF EXISTS "${config.db.database}"`);}finally{await c.end();}await create();await migrate();await seed();}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const action={create,migrate,seed,reset}[process.argv[2]];if(!action)throw new Error('Unknown database operation');await action();console.log(`${process.argv[2]} succeeded`);}catch(e){console.error(e.message);process.exitCode=1;}}
