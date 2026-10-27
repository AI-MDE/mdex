import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startRuntime} from '@ai-mde/runtime/server';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
export const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
// Isolated records and process: never changes the real application's data or configuration.
export async function fixture(){
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'hr-case-'));
 for(const dir of ['specs','method'])fs.cpSync(path.join(source,dir),path.join(project,dir),{recursive:true});
 fs.mkdirSync(path.join(project,'app'),{recursive:true});fs.cpSync(path.join(source,'app/backend'),path.join(project,'app/backend'),{recursive:true});
 // Its package.json too: the application's code is ES modules ("type": "module").
 fs.copyFileSync(path.join(source,'app/package.json'),path.join(project,'app/package.json'));
 // The Entity Classes import the runtime (@ai-mde/runtime): the copy finds it in the application's own packages.
 fs.symlinkSync(path.join(source,'app/node_modules'),path.join(project,'app/node_modules'),'junction');
 fs.mkdirSync(path.join(project,'app/data'),{recursive:true});
 const records={Employee:[{id:uid(1),fullName:'Maya Chen',email:'maya@example.test',jobTitle:'Designer',startDate:'2025-01-01',version:1}],Client:[{id:uid(11),name:'Northstar Studio'}],Project:[{id:uid(21),deliversWorkFor:uid(11),name:'Customer experience refresh',description:'Delivery',startDate:'2026-01-01',endDate:'2026-12-31'}],ProjectAssignment:[{id:uid(41),belongsTo:uid(21),assigns:uid(1),responsibility:'Experience design',startDate:'2026-07-01',endDate:'2026-12-31',allocationPercent:60}],PerformanceReview:[{id:uid(31),assessedEmployee:uid(1),reviewer:uid(1),periodStart:'2026-01-01',periodEnd:'2026-06-30',reviewDate:'2026-07-01',summary:'Progress',strengths:'Delivery',developmentActions:'Mentoring'}],ClientContact:[{id:uid(51),represents:uid(11),worksWith:uid(21),name:'Jamie Client',email:'jamie@example.test',role:'Sponsor',version:1}],
  // The ad-hoc-work capability's initial lists (its overview's Lists; migration 007 on PostgreSQL).
  WorkItemType:['Case','Task','Follow-up'].map(code=>({code,title:code,active:true})),AssignmentType:['Responsible','Candidate'].map(code=>({code,title:code,active:true}))};
 fs.writeFileSync(path.join(project,'app/data/data.json'),JSON.stringify({type:'data',records}));
 fs.writeFileSync(path.join(project,'.env'),'MDE_PERSISTENCE=json\nMDE_LOG_LEVEL=error\n');
 let running=await startRuntime({project,port:0});let url='http://127.0.0.1:'+running.server.address().port;
 async function api(entity,method='GET',body,role='projectCoordinator',id=''){
  const r=await fetch(url+'/api/'+entity+(id?'/'+id:''),{method,headers:{'content-type':'application/json','x-role':role,'x-actor':'Test user'},body:body?JSON.stringify(body):undefined});
  return {status:r.status,data:r.status===204?null:await r.json()};
 }
 return {project,api,get url(){return url},async restart(){await running.stop();running=await startRuntime({project,port:0});url='http://127.0.0.1:'+running.server.address().port;},async close(){await running.stop();fs.rmSync(project,{recursive:true,force:true});}};
}
