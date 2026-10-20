import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,uid} from './helpers/cases.mjs';
// Coordinate case work on the work-items Feature: a case (a WorkItem of type Case), its tasks under it,
// links to business records, one Responsible at a time, immutable comments, completion.
const record=(entity,id)=>({kind:'record',entity,id});
test('HTTP case workflow persists links, typed assignments, completion and immutable comments',async()=>{
 const f=await fixture();try{
  const run=(entity,operation,body,role='projectCoordinator')=>f.api(entity+'/'+operation,'POST',body,role);
  const c=await f.api('WorkItem','POST',{type:'Case',title:'Delivery follow-up'});assert.equal(c.status,201);assert.equal(c.data.status,'open');
  assert.equal((await f.api('WorkItem','POST',{type:'Case',title:'   '})).status,400);
  // case-structure: a case at the top; a task directly under a case.
  assert.equal((await f.api('WorkItem','POST',{type:'Task',title:'Orphan'})).status,422);
  assert.equal((await f.api('WorkItem','POST',{type:'Case',title:'Nested',parent:c.data.id})).status,422);
  // A record is linked by someone who may read it: a coordinator does not read reviews; a manager does.
  for(const [entity,n,role]of [['Project',21,'projectCoordinator'],['ProjectAssignment',41,'projectCoordinator'],['PerformanceReview',31,'peopleManager']])assert.equal((await run('WorkItem','link',{id:c.data.id,target:record(entity,uid(n))},role)).status,200);
  assert.notEqual((await run('WorkItem','link',{id:c.data.id,target:record('PerformanceReview',uid(31))})).status,200);
  assert.notEqual((await run('WorkItem','link',{id:c.data.id,target:record('Project',randomUUID())})).status,200);
  assert.equal((await run('WorkItem','link',{id:c.data.id,target:record('Project',uid(21))})).status,409);
  assert.notEqual((await run('WorkItem','link',{id:c.data.id,target:record('Unknown',uid(21))})).status,200);
  const t=await f.api('WorkItem','POST',{type:'Task',title:'Confirm next steps',parent:c.data.id});assert.equal(t.status,201,JSON.stringify(t));assert.equal(t.data.status,'open');assert.equal(t.data.completedAt,undefined);assert.equal(t.data.createdBy,'Test user');assert.ok(Date.parse(t.data.createdAt));
  assert.equal((await f.api('WorkItem','POST',{type:'Task',title:'Done',parent:c.data.id,status:'completed'})).data.status,'open');
  assert.equal((await run('WorkItem','reclassify',{id:t.data.id,type:'Case'})).status,422);
  let r=await run('WorkItem','reclassify',{id:t.data.id,type:'Follow-up'},'peopleManager');assert.equal(r.status,200);assert.equal(r.data.type,'Follow-up');assert.equal(r.data.originalType,'Task');
  // single-responsible: a new Responsible ends the earlier one, which is kept.
  r=await run('Assignment','assign',{workItem:t.data.id,type:'Responsible',assignee:record('Employee',uid(1))},'peopleManager');assert.equal(r.status,200);
  r=await run('Assignment','assign',{workItem:t.data.id,type:'Responsible',assignee:record('ClientContact',uid(51))},'hrAdministrator');assert.equal(r.status,200);
  const assignments=(await f.api('Assignment')).data;assert.equal(assignments.length,2);assert.deepEqual(assignments.filter(a=>a.active).map(a=>a.assignee.entity),['ClientContact']);assert.ok(assignments.find(a=>!a.active).endedAt);
  assert.notEqual((await run('Assignment','assign',{workItem:t.data.id,type:'Responsible',assignee:record('Project',uid(21))})).status,200);
  const comment=await run('Comment','add',{about:record('WorkItem',t.data.id),text:'Agreed with client.',createdBy:'Forged',createdAt:'2000-01-01'});assert.equal(comment.status,200);assert.equal(comment.data.createdBy,'Test user');assert.notEqual(comment.data.createdAt,'2000-01-01');
  assert.notEqual((await run('Comment','add',{about:record('WorkItem',t.data.id),text:'  '})).status,200);
  assert.notEqual((await f.api('Comment','PATCH',{text:'Rewrite'},'projectCoordinator',comment.data.id)).status,200);
  const complete=await run('WorkItem','complete',{id:t.data.id});assert.equal(complete.status,200);assert.equal(complete.data.status,'completed');assert.ok(Date.parse(complete.data.completedAt));
  r=await f.api('WorkItem','PATCH',{title:'Next steps confirmed',completedAt:null},'projectCoordinator',t.data.id);assert.equal(r.status,400);
  r=await f.api('WorkItem','PATCH',{title:'Next steps confirmed'},'projectCoordinator',t.data.id);assert.equal(r.status,200);assert.equal(r.data.completedAt,complete.data.completedAt);
  assert.equal((await run('WorkItem','reopen',{id:t.data.id})).status,403);
  assert.equal((await f.api('WorkItem','GET',undefined,'unknown')).status,403);
  assert.equal((await f.api('WorkItem','DELETE',undefined,'projectCoordinator',t.data.id)).status,403);
  // A record an open work item links is not deleted (the Feature's restrict).
  assert.notEqual((await f.api('Project','DELETE',undefined,'projectCoordinator',uid(21))).status,204);
  const tree=await run('WorkItem','tree',{id:c.data.id});assert.equal(tree.data.children.length,2);
  await f.restart();r=await f.api('WorkItem','GET',undefined,'peopleManager',t.data.id);assert.equal(r.data.title,'Next steps confirmed');assert.equal(r.data.completedAt,complete.data.completedAt);
  assert.equal((await f.api('Comment')).data.length,1);assert.equal((await f.api('Link')).data.length,3);
 }finally{await f.close();}
});
