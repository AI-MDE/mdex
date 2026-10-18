import {beforeAll,afterAll,test,expect} from 'vitest';
import pg from 'pg';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import dotenv from 'dotenv';
// @ts-ignore Local service is JavaScript, shared with the web server.
import {assignmentRequests} from '../backend/assignment-requests.mjs';
dotenv.config({path:'../.env',quiet:true});
const database='hrproto_approvals_'+Date.now(),connection={host:process.env.DB_HOST,port:Number(process.env.DB_PORT),user:process.env.DB_USER,password:process.env.DB_PASSWORD};
let admin:pg.Client,pool:pg.Pool,service:any;
const employee=randomUUID(),manager=randomUUID(),client=randomUUID(),project=randomUUID(),contact=randomUUID();
const proposal=()=>({employeeId:employee,managerId:manager,projectId:project,clientContactId:contact,responsibility:'Delivery approval test',startDate:'2027-02-01',endDate:'2027-02-28',allocationPercent:10,rate:120,currency:'CAD',rateBasis:'hour'});
beforeAll(async()=>{
 admin=new pg.Client({...connection,database:'postgres'});await admin.connect();await admin.query(`CREATE DATABASE "${database}"`);
 pool=new pg.Pool({...connection,database});
 for(const name of fs.readdirSync('migrations').sort())await pool.query(fs.readFileSync('migrations/'+name,'utf8'));
 for(const [id,name] of [[employee,'Approval Employee'],[manager,'Approval Manager']])await pool.query('INSERT INTO employees(id,full_name,email,job_title,start_date) VALUES($1,$2,$3,$4,$5)',[id,name,id+'@example.test','Consultant','2027-01-01']);
 await pool.query('INSERT INTO clients(id,name) VALUES($1,$2)',[client,'Approval Client']);
 await pool.query('INSERT INTO projects(id,client_id,name,description,start_date,end_date) VALUES($1,$2,$3,$4,$5,$6)',[project,client,'Approval Project','Demo','2027-01-01','2027-12-31']);
 await pool.query('INSERT INTO client_contacts(id,client_id,project_id,name,email,role) VALUES($1,$2,$3,$4,$5,$6)',[contact,client,project,'Approval Contact','client@example.test','Sponsor']);
 service=assignmentRequests(pool);
});
afterAll(async()=>{await pool?.end();if(admin){await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);await admin.end();}});
const decision=(r:any,role:string,actor:string,extra:any={})=>service.decide(r.id,{version:r.version,decision:'approve',comment:'Agreed',agreeTerms:true,...extra},role,actor);
async function internal(r:any){r=await decision(r,'employee',employee);return decision(r,'peopleManager',manager);}

test('Parallel internal decisions in either order unlock client; confirmation creates one assignment and immutable history',async()=>{
 for(const order of [['employee',employee,'peopleManager',manager],['peopleManager',manager,'employee',employee]]){
  let r=await service.submit(proposal(),'projectCoordinator');const initial=r.history;
  expect(r.status).toBe('Internal approval');expect(await service.list('clientApprover',contact)).not.toContainEqual(expect.objectContaining({id:r.id}));
  await expect(decision(r,'clientApprover',contact)).rejects.toMatchObject({status:403});
  r=await decision(r,order[0],order[1]);expect(r.status).toBe('Internal approval');
  r=await decision(r,order[2],order[3]);expect(r.status).toBe('Client approval');
  await expect(decision(r,'clientApprover',contact,{agreeTerms:false})).rejects.toMatchObject({status:400});
  r=await decision(r,'clientApprover',contact);expect(r.status).toBe('Confirmed');expect(r.history).toHaveLength(4);expect(r.history[0]).toEqual(initial[0]);expect(r.history[3]).toMatchObject({agreedRate:'120.00',agreedStartDate:'2027-02-01'});
  expect((await pool.query('SELECT * FROM project_assignments WHERE id=$1',[r.assignmentId])).rowCount).toBe(1);
  await expect(decision(r,'clientApprover',contact)).rejects.toMatchObject({status:409});
 }
});
test('Concurrent decisions reject a stale version; retry preserves both decisions',async()=>{
 let r=await service.submit(proposal(),'projectCoordinator');
 const outcomes=await Promise.allSettled([decision(r,'employee',employee),decision(r,'peopleManager',manager)]);
 expect(outcomes.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect((outcomes.find(x=>x.status==='rejected') as PromiseRejectedResult).reason.status).toBe(409);
 r=(await service.list('projectCoordinator')).find((x:any)=>x.id===r.id);
 r=await decision(r,r.employeeDecision==='Pending'?'employee':'peopleManager',r.employeeDecision==='Pending'?employee:manager);
 expect(r.status).toBe('Client approval');expect(r.history).toHaveLength(3);
});
test('Approval requires the assigned person; employee comments and reject comments are mandatory',async()=>{
 const r=await service.submit(proposal(),'projectCoordinator');
 await expect(decision(r,'employee',manager)).rejects.toMatchObject({status:403});
 await expect(decision(r,'projectCoordinator','')).rejects.toMatchObject({status:403});
 await expect(decision(r,'employee',employee,{comment:''})).rejects.toMatchObject({status:400});
 await expect(decision(r,'peopleManager',manager,{decision:'reject',comment:''})).rejects.toMatchObject({status:400});
 const rejected=await decision(r,'employee',employee,{decision:'reject',comment:'Unavailable'});expect(rejected.status).toBe('Rejected');expect(rejected.assignmentId).toBeNull();
 await expect(decision(rejected,'peopleManager',manager)).rejects.toMatchObject({status:409});
});
test('Cancellation closes the request; submitted terms and prior history cannot be forged in a decision',async()=>{
 let r=await service.submit(proposal(),'projectCoordinator');
 r=await decision(r,'peopleManager',manager,{rate:1,status:'Confirmed',history:[]});expect(r.rate).toBe('120.00');expect(r.history).toHaveLength(2);expect(r.status).toBe('Internal approval');
 r=await service.decide(r.id,{version:r.version,decision:'cancel'},'projectCoordinator','');expect(r.status).toBe('Cancelled');
 await expect(decision(r,'employee',employee)).rejects.toMatchObject({status:409});
});
test('Invalid references, dates and terms are refused without creating a request',async()=>{
 await expect(service.submit({...proposal(),clientContactId:randomUUID()},'projectCoordinator')).rejects.toMatchObject({status:422});
 await expect(service.submit({...proposal(),managerId:employee},'projectCoordinator')).rejects.toMatchObject({status:422});
 await expect(service.submit({...proposal(),endDate:'2027-01-01'},'projectCoordinator')).rejects.toMatchObject({status:422});
 await expect(service.submit({...proposal(),rate:-1},'projectCoordinator')).rejects.toMatchObject({status:400});
 await expect(service.submit(proposal(),'employee')).rejects.toMatchObject({status:403});
});
test('Capacity gained by another assignment during approval rolls back client decision, history and assignment creation',async()=>{
 let r=await internal(await service.submit({...proposal(),startDate:'2027-06-01',endDate:'2027-06-30',allocationPercent:60},'projectCoordinator'));
 const other=await internal(await service.submit({...proposal(),startDate:'2027-06-01',endDate:'2027-06-30',allocationPercent:60},'projectCoordinator'));
 const outcomes=await Promise.allSettled([decision(r,'clientApprover',contact),decision(other,'clientApprover',contact)]);
 expect(outcomes.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect((outcomes.find(x=>x.status==='rejected') as PromiseRejectedResult).reason.status).toBe(422);
 const rows=await service.list('projectCoordinator');const pending=rows.find((x:any)=>[r.id,other.id].includes(x.id)&&x.status==='Client approval');expect(pending.history).toHaveLength(3);expect(pending.clientDecision).toBe('Pending');expect(pending.assignmentId).toBeNull();
 expect((await pool.query("SELECT count(*)::int n FROM project_assignments WHERE start_date='2027-06-01'")).rows[0].n).toBe(1);
});
