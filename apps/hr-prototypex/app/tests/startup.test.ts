import {test,expect} from 'vitest';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config({path:'../.env',quiet:true});

test('Fresh database start, repeat start, health and foreign-port refusal',async()=>{
 const database='hrproto_verify_'+Date.now();
 const env={...process.env,DB_NAME:database,MDE_PERSISTENCE:'postgres'};
 const run=(action:string,settings=env)=>spawnSync(process.execPath,['scripts/runtime.mjs',action],{env:settings,encoding:'utf8',windowsHide:true,timeout:180000});
 const admin=new pg.Client({host:env.DB_HOST,port:Number(env.DB_PORT),user:env.DB_USER,password:env.DB_PASSWORD,database:'postgres'});
 await admin.connect();
 let foreign:net.Server|undefined;
 try {
  expect((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount).toBe(0);
  const first=run('start');expect(first.status,first.stdout+first.stderr).toBe(0);
  const firstPid=JSON.parse(fs.readFileSync('logs/run.json','utf8')).pid;
  const inspect=async()=>{const db=new pg.Client({host:env.DB_HOST,port:Number(env.DB_PORT),user:env.DB_USER,password:env.DB_PASSWORD,database});await db.connect();try{return {employees:(await db.query('SELECT count(*)::int n FROM employees')).rows[0].n,migrations:(await db.query('SELECT count(*)::int n FROM schema_migrations')).rows[0].n};}finally{await db.end();}};
  const before=await inspect();expect(before.employees).toBeGreaterThan(0);expect(before.migrations).toBe(fs.readdirSync('migrations').length);
  expect(run('health').status).toBe(0);
  const again=run('start');expect(again.status,again.stdout+again.stderr).toBe(0);
  expect(JSON.parse(fs.readFileSync('logs/run.json','utf8')).pid).not.toBe(firstPid);
  expect(await inspect()).toEqual(before);
  expect(run('stop').status).toBe(0);
  foreign=net.createServer();await new Promise<void>((resolve,reject)=>{foreign!.once('error',reject);foreign!.listen(0,'127.0.0.1',resolve);});
  const port=(foreign.address() as net.AddressInfo).port;
  const refused=run('start',{...env,MDE_RUNTIME_PORT:String(port)});
  expect(refused.status).toBe(1);expect(refused.stdout).toContain('occupied by another process');expect(foreign.listening).toBe(true);
 } finally {
  if(foreign)await new Promise<void>(resolve=>foreign!.close(()=>resolve()));
  run('stop');
  try {await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);} finally {
   await admin.end();
   // The developer may already have a separately owned instance on the configured port. Preserve it
   // rather than turning environmental ownership into a failure of the disposable startup fixture.
   run('start',process.env as typeof env);
  }
 }
},240000);
