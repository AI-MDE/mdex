// Compile the ad-hoc capability's business meaning from its owning Markdown requirements.
// Storage and rule-method choices here are realization, not a second business model.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const base='specs/requirements/capabilities/ad-hoc-work';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const write=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),JSON.stringify(v,null,2)+'\n');};
const section=(s,name)=>s.split('## '+name+'\n')[1]?.split('\n## ')[0].trim()||'';
const snake=s=>s.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const actors=['hrAdministrator','peopleManager','projectCoordinator'];
const choices={Case:['case','cases','Cases'],CaseObject:['case-object','case_objects','Case objects'],Activity:['activity','activities','Activities'],ActivityComment:['activity-comment','activity_comments','Activity comments']};
const methods={Case:'caseDetails',CaseObject:'caseObject',Activity:'activityDetails',ActivityComment:'commentDetails'};
const design={type:'capability-design',capability:'ad-hoc-work',realizes:base+'/overview.md',entities:{},rules:{},useCases:{},pages:{}};
for(const [name,[file,table,plural]] of Object.entries(choices)){
 const realizes=base+'/case/'+file+'.md',s=read(realizes),attributes={},relationships={};
 for(const line of section(s,'Attributes').split('\n').filter(l=>l.startsWith('| ')&&!l.startsWith('| Attribute'))){
  const [key,businessType,required,description]=line.split('|').slice(1,-1).map(x=>x.trim());
  const a={title:key.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase()),description,businessType,column:snake(key),type:({uuid:'uuid',datetime:'timestamptz',integer:'integer'}[businessType]||'text'),nullable:required!=='Yes'};
  if(key==='id')a.key='primary';
  if(businessType==='enum')a.values=description.split(';')[0].replace(/\.$/,'').replace(/, or /,', ').replace(/ or /,', ').split(', ');
  if(key==='status')a.default='created';
  if(name==='Activity'&&key==='type')a.default='Task';
  attributes[key]=a;
 }
 for(const line of section(s,'Relationships').split('\n').filter(l=>l.startsWith('| [') )){
  const [related,role,cardinality,,cascade,description]=line.split('|').slice(1,-1).map(x=>x.trim());
  const target=related.match(/\[([^\]]+)\]/)[1];
  relationships[role]={title:role.replace(/([A-Z])/g,' $1'),description,column:snake(role)+'_id',references:target,nullable:cardinality==='0..1',onDelete:'restrict',index:true};
 }
 const rules=section(s,'Rules').split('\n').filter(l=>l.startsWith('- **'));
 const ruleId='ad-hoc-'+file;
 design.rules[ruleId]={realizes,title:file.replaceAll('-',' '),text:rules.map(l=>l.split('** — ')[1]).join(' '),entity:name,kind:'code',method:methods[name],message:'The '+file.replaceAll('-',' ')+' is invalid.'};
 const features={};
 if(s.includes('- optimistic-concurrency'))features['optimistic-concurrency']={};
 if(s.includes('- immutable-record'))features['immutable-record']={};
 if(s.includes('- audit-trail:'))features['audit-trail']={created:true,createdBy:true,updated:false,updatedBy:false,history:'none'};
 const operations={};
 for(const m of section(s,'Operations').matchAll(/- \*\*(\w+)\*\*/g)){
  const op=m[1].toLowerCase();operations[op]={inputs:op==='read'?[]:[...Object.keys(attributes).filter(k=>k!=='id'&&k!=='processedAt'),...Object.keys(relationships)],outputs:op==='read'?'list':'record'};
  if(op!=='read')operations[op].enforces=[{rule:ruleId,where:'service',refusal:{status:422,code:'business-rule'}}];
 }
 design.entities[name]={realizes,title:plural==='Cases'?'Case':plural.replace(/s$/,''),plural,description:section(s,'Purpose'),storage:{table},attributes,relationships,label:s.match(/\*\*Display label:\*\* (.+)/)[1].split(' '),states:null,features,operations};
 if(name==='Activity')design.entities[name].states={attribute:'status',values:attributes.status.values,initial:attributes.status.default,transitions:[{from:'created',to:'completed',operation:'update'}]};
 if(features['optimistic-concurrency'])design.entities[name].extra={version:{type:'integer',feature:'optimistic-concurrency'}};
 if(features['audit-trail'])Object.assign(design.entities[name].extra??={}, {createdAt:{type:'timestamptz',feature:'audit-trail'},createdBy:{type:'text',feature:'audit-trail'}});
}
const source=base+'/use-cases/coordinate-case-work.md',uc=read(source);
const entityFiles={...Object.fromEntries(Object.keys(choices).map(n=>[n,n])),Employee:'Employee',ClientContact:'ClientContact'};
const operations=[...section(uc,'Flow').matchAll(/- \[([^\]]+)\]\([^\n]+?\) — ([^\n]+)/g)].flatMap(m=>m[2].split(', ').map(op=>entityFiles[m[1]]+'.'+op.toLowerCase()));
design.useCases['coordinate-case-work']={realizes:source,title:'Coordinate case work',goal:section(uc,'Goal'),steps:section(uc,'Flow').split('\n').filter(l=>/^\d+\./.test(l)).map(l=>l.replace(/^\d+\. /,'')),alternatives:section(uc,'Alternatives / Conditions').split('\n').filter(l=>l.startsWith('- ')).map(l=>l.slice(2)),actors,operations:[...new Set(operations)],pages:['cases','case']};
for(const [id,route,kind,title]of [['cases','/cases','list','Cases'],['case','/cases/:id','detail','Case activities']])design.pages[id]={realizes:'specs/design/page-set.md#'+id,title,route,kind,entity:'Case',useCase:'coordinate-case-work',roles:actors,fields:['title','description'],actions:design.useCases['coordinate-case-work'].operations,links:id==='cases'?['case']:['cases']};
write('specs/design/capabilities/ad-hoc-work/design.json',design);
// Re-derive grants from the compiled use cases, preserving only role descriptions.
const previous=JSON.parse(read('specs/design/authorization.json'));
const grants={$comment:'Generated from compiled use-case actors and operations by app/scripts/design-activities.mjs. Edit the owning requirements and regenerate.',roles:previous.roles};
for(const folder of fs.readdirSync(path.join(root,'specs/design/capabilities'))){
 const d=JSON.parse(read('specs/design/capabilities/'+folder+'/design.json'));
 for(const u of Object.values(d.useCases||{}))for(const item of u.operations||[]){const [e,op]=item.split('.');const g=(grants[e]??={});g[op]=[...new Set([...(g[op]||[]),...u.actors])].sort();if(op!=='read')g.read=[...new Set([...(g.read||[]),...u.actors])].sort();}
}
// Explicit denials for undeclared CRUD: the runtime has a legacy allow fallback.
for(const name of Object.keys(choices))for(const op of ['create','read','update','delete'])grants[name][op]??=[];
write('specs/design/authorization.json',grants);
console.log('Compiled case requirements, design and use-case grants.');
