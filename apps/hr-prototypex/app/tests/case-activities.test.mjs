import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,uid} from './helpers/cases.mjs';
test('HTTP case workflow persists references, assignments, completion and immutable comments',async()=>{
 const f=await fixture();try{
  const c=await f.api('Case','POST',{title:'Delivery follow-up'});assert.equal(c.status,201);assert.equal(c.data.version,1);
  assert.equal((await f.api('Case','POST',{title:'   '})).status,422);
  for(const [objectType,n]of [['Project',21],['ProjectAssignment',41],['PerformanceReview',31]])assert.equal((await f.api('CaseObject','POST',{case:c.data.id,objectType,objectId:uid(n)})).status,201);
  assert.equal((await f.api('CaseObject','POST',{case:c.data.id,objectType:'Project',objectId:randomUUID()})).status,422);
  assert.equal((await f.api('CaseObject','POST',{case:c.data.id,objectType:'Project',objectId:uid(21)})).status,422);
  assert.equal((await f.api('CaseObject','POST',{case:c.data.id,objectType:'Unknown',objectId:uid(21)})).status,422);
  const a=await f.api('Activity','POST',{case:c.data.id,title:'Confirm next steps'});assert.equal(a.status,201,JSON.stringify(a));assert.equal(a.data.status,'created');assert.equal(a.data.type,'Task');assert.equal(a.data.processedAt,null);assert.equal(a.data.createdBy,'Test user');assert.ok(Date.parse(a.data.createdAt));
  assert.equal((await f.api('Activity','POST',{case:c.data.id,title:'Done',status:'completed'})).status,422);
  assert.equal((await f.api('Activity','POST',{case:c.data.id,title:'Both',assignedEmployee:uid(1),assignedContact:uid(51)})).status,422);
  let r=await f.api('Activity','PATCH',{assignedEmployee:uid(1),version:1},'peopleManager',a.data.id);assert.equal(r.status,200);assert.equal(r.data.version,2);
  assert.equal((await f.api('Activity','PATCH',{title:'Stale edit',version:1},'hrAdministrator',a.data.id)).status,409);
  r=await f.api('Activity','PATCH',{assignedEmployee:null,assignedContact:uid(51),version:2},'hrAdministrator',a.data.id);assert.equal(r.status,200);assert.equal(r.data.assignedEmployee,null);
  const comment=await f.api('ActivityComment','POST',{activity:a.data.id,text:'Agreed with client.',createdBy:'Forged',createdAt:'2000-01-01'});assert.equal(comment.status,201);assert.equal(comment.data.createdBy,'Test user');assert.notEqual(comment.data.createdAt,'2000-01-01');
  assert.equal((await f.api('ActivityComment','POST',{activity:a.data.id,text:'  '})).status,422);
  assert.equal((await f.api('ActivityComment','PATCH',{text:'Rewrite'},'projectCoordinator',comment.data.id)).status,403);
  const complete=await f.api('Activity','PATCH',{status:'completed',processedAt:'2000-01-01',version:3},'projectCoordinator',a.data.id);assert.equal(complete.status,200);assert.ok(Date.parse(complete.data.processedAt));assert.notEqual(complete.data.processedAt,'2000-01-01');assert.equal(complete.data.createdAt,a.data.createdAt);
  r=await f.api('Activity','PATCH',{title:'Next steps confirmed',processedAt:null,version:4},'projectCoordinator',a.data.id);assert.equal(r.status,200);assert.equal(r.data.processedAt,complete.data.processedAt);
  assert.equal((await f.api('Activity','PATCH',{status:'created',version:5},'projectCoordinator',a.data.id)).status,422);
  assert.equal((await f.api('Activity','GET',undefined,'unknown')).status,403);
  assert.equal((await f.api('Activity','DELETE',undefined,'projectCoordinator',a.data.id)).status,403);
  const other=await f.api('Case','POST',{title:'Other case'});
  assert.equal((await f.api('Activity','PATCH',{case:other.data.id,version:5},'projectCoordinator',a.data.id)).status,422);
  assert.equal((await f.api('Activity','PATCH',{createdAt:'2000-01-01',version:5},'projectCoordinator',a.data.id)).status,400);
  await f.restart();r=await f.api('Activity','GET',undefined,'peopleManager',a.data.id);assert.equal(r.data.title,'Next steps confirmed');assert.equal(r.data.processedAt,complete.data.processedAt);
  assert.equal((await f.api('ActivityComment')).data.length,1);assert.equal((await f.api('CaseObject')).data.length,3);
 }finally{await f.close();}
});
