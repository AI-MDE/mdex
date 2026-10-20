// Compile the ad-hoc-work capability's design from its requirements: the concepts the work-items
// Feature contributes (and comments, which it uses), as the Method's catalog defines them, applied
// with the parameters in the capability's overview (method/metamodel/feature.md, A Feature that
// contributes concepts); its own rules on those concepts; its use case and pages. Then re-derive the
// grants of every capability from the compiled use cases. Storage and rule-method choices here are
// realization, not a second business model.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const base='specs/requirements/capabilities/ad-hoc-work';
const overview=base+'/overview.md';
const read=p=>fs.readFileSync(path.join(root,p),'utf8').replace(/\r\n/g,'\n');
const write=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),JSON.stringify(v,null,2)+'\n');};
const section=(s,name)=>s.split('## '+name+'\n')[1]?.split('\n## ')[0].trim()||'';
const snake=s=>s.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const camel=s=>s.trim().replace(/[- ](\w)/g,(_,c)=>c.toUpperCase()).replace(/^./,c=>c.toLowerCase());
const titled=s=>s.replace(/([A-Z])/g,' $1').toLowerCase().replace(/^./,c=>c.toUpperCase());
const actors=['hrAdministrator','peopleManager','projectCoordinator'];

// ---- the Feature, as the Method defines it ----
const version=read('method/VERSION.md').match(/\d+\.\d+\.\d+/)[0];
const catalog=JSON.parse(read('method/optional-features/catalog.json'));
const feature=id=>{const all=catalog.features||catalog;return Array.isArray(all)?all.find(f=>f.id===id):all[id];};
const workItems=feature('work-items'),comments=feature('comments');
const text=read(overview),features=section(text,'Features');
const applied=features.match(/^- work-items:\s*(\{.*\})\s*$/m);
if(!applied)throw new Error(overview+': `## Features` does not apply work-items with its parameters');
const options=JSON.parse(applied[1]);

// What the design says that the Feature's tables do not: what each concept is, and its storage.
const concepts={
 WorkItem:{feature:workItems,description:'Anything that can be acted on, tracked or reclassified, in a hierarchy: here a case, or a task under one.',table:'wi_work_item',label:['title']},
 WorkItemType:{feature:workItems,description:'What a work item is called: an entry of the list the capability seeds.',table:'wi_work_item_type',label:['title']},
 AssignmentType:{feature:workItems,description:'How an assignee is involved: an entry of the list the capability seeds.',table:'wi_assignment_type',label:['title']},
 Assignment:{feature:workItems,description:'One assignee involved in a work item.',table:'wi_assignment',label:['type']},
 Link:{feature:workItems,description:'One thing a work item is about.',table:'wi_link',label:['name']},
 Comment:{feature:comments,description:'A remark about a work item, never changed.',table:'wi_comment',label:['text']},
};
const listKey={WorkItemType:'code',AssignmentType:'code'};
const notNullSystem=new Set(['createdAt','createdBy','assignedBy','assignedAt']);
const columnType={uuid:'uuid',string:'text',text:'text',datetime:'timestamptz',boolean:'boolean',object:'jsonb',target:'target'};
const design={type:'capability-design',capability:'ad-hoc-work',realizes:overview,entities:{},rules:{},useCases:{},pages:{},events:{}};
for(const [name,c] of Object.entries(concepts)){
 const def=c.feature.concepts[name],attributes={},relationships={};
 for(const [a,s] of Object.entries(def.attributes)){
  if(concepts[s.type]){relationships[a]={title:titled(a),column:snake(a)+(listKey[s.type]?'_code':'_id'),references:s.type,nullable:!s.required,onDelete:'restrict',index:true};continue;}
  const enumValues=s.type.match(/^enum\((.+)\)$/)?.[1].split(',').map(v=>v.trim());
  const businessType=enumValues?'enum':s.type;
  const x={title:titled(a),businessType,column:snake(a),type:enumValues?'text':columnType[s.type],nullable:s.system?!notNullSystem.has(a):!s.required};
  if(a===(listKey[name]??'id'))x.key='primary';
  if(enumValues)x.values=enumValues;
  if(a==='active'&&listKey[name])x.default=true;
  attributes[a]=x;
 }
 const operations=Object.fromEntries([...new Set(['read',...def.operations])].map(op=>[op,{inputs:[],outputs:op==='read'||op==='tree'||op==='history'?(op==='read'?'list':'record'):'record'}]));
 design.entities[name]={realizes:overview,provider:{feature:c.feature.id,version,options},title:titled(name),description:c.description,storage:{table:c.table},attributes,relationships,label:c.label,states:null,operations};
}
design.entities.WorkItem.states={attribute:'status',values:['open','completed','cancelled'],initial:'open',transitions:[{from:'open',to:'completed',operation:'complete'},{from:'open',to:'cancelled',operation:'cancel'},{from:'completed',to:'open',operation:'reopen'},{from:'cancelled',to:'open',operation:'reopen'}]};

// The Feature's events, each on its concept's operation, with the facts the Feature names.
const facts={WorkItem:['type','parent'],Assignment:['type','assignee','workItem'],Comment:['about']};
for(const e of [...workItems.events,...comments.events]){
 const m=e.text.match(/^(.+?): on (\w+)\.(\w+)/);
 const extra=e.id==='work-item-reclassified'?['originalType']:e.id==='work-item-completed'?['output']:[];
 design.events[e.id]={realizes:overview,title:m[1],subject:m[2],on:[m[2]+'.'+m[3]],facts:[...facts[m[2]],...extra],version:1};
}

// ---- the capability's own rules on the concepts ----
const rules={
 'case-structure':{entity:'WorkItem',method:'caseStructure',message:'A case is at the top; a task sits directly under a case.',on:['create','move','reclassify']},
 'single-responsible':{entity:'Assignment',method:'singleResponsible',message:'A work item has one Responsible at a time.',on:['assign']},
};
for(const [id,r] of Object.entries(rules)){
 const realizes=base+'/business-rules/'+id+'.md',s=read(realizes);
 design.rules[id]={realizes,title:s.match(/^title:\s*(.+)$/m)[1].trim(),text:section(s,'Statement'),entity:r.entity,kind:'code',method:r.method,message:r.message};
 for(const op of r.on)(design.entities[r.entity].operations[op].enforces??=[]).push({rule:id,where:'service',refusal:{status:422,code:'business-rule'}});
}

// ---- the use case and its pages ----
const source=base+'/use-cases/coordinate-case-work.md',uc=read(source);
const operations=[...section(uc,'Flow').matchAll(/- \[([^\]]+)\]\([^\n]+?\) — ([^\n]+)/g)].flatMap(m=>m[2].split(', ').map(op=>m[1]+'.'+camel(op)));
design.useCases['coordinate-case-work']={realizes:source,title:'Coordinate case work',goal:section(uc,'Goal'),steps:section(uc,'Flow').split('\n').filter(l=>/^\d+\./.test(l)).map(l=>l.replace(/^\d+\. /,'')),alternatives:section(uc,'Alternatives / Conditions').split('\n').filter(l=>l.startsWith('- ')).map(l=>l.slice(2)),actors,operations:[...new Set(operations)],pages:['cases','case']};
const changes=design.useCases['coordinate-case-work'].operations.filter(o=>!o.endsWith('.read'));
design.pages.cases={realizes:'specs/design/page-set.md#cases',title:'Cases',route:'/cases',kind:'list',entity:'WorkItem',useCase:'coordinate-case-work',roles:actors,fields:['title','description'],actions:['WorkItem.create'],links:['case']};
design.pages.case={realizes:'specs/design/page-set.md#case',title:'Case tasks',route:'/cases/:id',kind:'detail',entity:'WorkItem',useCase:'coordinate-case-work',roles:actors,fields:['title','description','status','completedAt'],actions:changes,links:['cases']};
write('specs/design/capabilities/ad-hoc-work/design.json',design);

// ---- the grants, re-derived from every capability's compiled use cases ----
const previous=JSON.parse(read('specs/design/authorization.json'));
const grants={$comment:'Generated from compiled use-case actors and operations by app/scripts/design-activities.mjs. Edit the owning requirements and regenerate.',roles:previous.roles};
for(const folder of fs.readdirSync(path.join(root,'specs/design/capabilities'))){
 const d=JSON.parse(read('specs/design/capabilities/'+folder+'/design.json'));
 for(const u of Object.values(d.useCases||{}))for(const item of u.operations||[]){const [e,op]=item.split('.');const g=(grants[e]??={});g[op]=[...new Set([...(g[op]||[]),...u.actors])].sort();if(op!=='read')g.read=[...new Set([...(g.read||[]),...u.actors])].sort();}
}
// Explicit denials for every operation of the contributed entities no use case invokes: the runtime
// has a legacy allow fallback.
for(const [name,e] of Object.entries(design.entities))for(const op of [...Object.keys(e.operations),'create','update','delete'])(grants[name]??={})[op]??=[];
write('specs/design/authorization.json',grants);
console.log('Compiled the ad-hoc-work design (work-items '+version+') and use-case grants.');
