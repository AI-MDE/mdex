import {test,expect} from 'vitest';
import pg from 'pg';
import dotenv from 'dotenv';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
dotenv.config({path:'../.env',quiet:true});

test('External provisioning creates a login and owned database without altering existing credentials',async()=>{
 const env=process.env;
 const connection={host:env.DB_HOST,port:Number(env.DB_PORT),user:env.DB_USER,password:env.DB_PASSWORD,database:'postgres'};
 const admin=new pg.Client(connection);await admin.connect();
 const suffix=randomUUID().replaceAll('-',''),role='hrproto_login_'+suffix,db='hrproto_db_'+suffix;
 const password="Test'\\"+randomUUID();
 const run=(withAdmin:boolean,pass=password)=>spawnSync(process.execPath,['scripts/database.mjs','create'],{
  cwd:process.cwd(),encoding:'utf8',windowsHide:true,timeout:30000,
  env:{...env,DB_MODE:'external',DB_USER:role,DB_PASSWORD:pass,DB_NAME:db,DB_ADMIN_USER:withAdmin?env.DB_USER:'',DB_ADMIN_PASSWORD:withAdmin?env.DB_PASSWORD:''}
 });
 try{
  const missing=run(false);expect(missing.status).toBe(1);expect(missing.stderr).toContain('CREATE ROLE');expect(missing.stderr).not.toContain(password);
  const created=run(true);expect(created.status,created.stderr).toBe(0);
  const record=(await admin.query('SELECT rolcanlogin, rolcreatedb, rolpassword FROM pg_authid WHERE rolname=$1',[role])).rows[0];
  expect(record.rolcanlogin).toBe(true);expect(record.rolcreatedb).toBe(true);
  expect((await admin.query('SELECT pg_get_userbyid(datdba) owner FROM pg_database WHERE datname=$1',[db])).rows[0].owner).toBe(role);
  const app=new pg.Client({...connection,user:role,password,database:db});await app.connect();expect((await app.query('SELECT current_user')).rows[0].current_user).toBe(role);await app.end();
  const again=run(true,'different-password');expect(again.status,again.stderr).toBe(0);
  expect((await admin.query('SELECT rolpassword FROM pg_authid WHERE rolname=$1',[role])).rows[0].rolpassword).toBe(record.rolpassword);
  expect(run(false).status).toBe(0);
 }finally{
  await admin.query(`DROP DATABASE IF EXISTS "${db}"`);
  await admin.query(`DROP ROLE IF EXISTS "${role}"`);
  await admin.end();
 }
});
