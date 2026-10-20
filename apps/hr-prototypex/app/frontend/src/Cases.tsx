import React, {useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, TextInput, TextArea, Select, SelectItem, InlineNotification, Tag} from '@carbon/react';
import {model, routes, label} from '../../shared/model';
import {create, update, run} from './data';
// Coordinate case work on the work-items Feature (specs/requirements/capabilities/ad-hoc-work): a case
// is a WorkItem of type Case at the top; its tasks are the WorkItems under it. A case links business
// records (Link); a task has at most one Responsible (Assignment) and an append-only discussion (Comment).
type Row = Record<string, any>;
type Props = {store: Record<string, Row[]>; can: (entity: string, operation?: string) => boolean; changed: (message: string) => void};
const CASE = 'Case', RESPONSIBLE = 'Responsible';
const objectTypes = ['Employee', 'Project', 'ProjectAssignment', 'PerformanceReview', 'Client', 'ClientContact'];
const date = (value?: string, none = 'Not completed') => value ? new Date(value).toLocaleString() : none;
const record = (entity: string, id: string) => ({kind: 'record', entity, id});
const ErrorMessage = ({message}: {message: string}) => message ? <InlineNotification kind="error" title="Unable to save" subtitle={message} hideCloseButton/> : null;
const tasksOf = (store: Props['store'], caseId?: string) => (store.WorkItem || []).filter(w => w.parentId === caseId);
const linksOf = (store: Props['store'], id?: string) => (store.Link || []).filter(l => l.workItemId === id);
/** The task's active Responsible assignment, if any. */
const responsible = (store: Props['store'], task: Row) => (store.Assignment || []).find(a => a.workItemId === task.id && a.typeCode === RESPONSIBLE && a.active);
const assigneeValue = (a?: Row) => a ? a.assignee.entity + ':' + a.assignee.id : '';
function assigneeName(a: Row | undefined, store: Props['store']) {
 if (!a) return 'Unassigned';
 const row = store[a.assignee.entity]?.find(r => r.id === a.assignee.id);
 return row ? label(a.assignee.entity, row) : 'Assignee unavailable';
}
function Assignees({value, onChange, store, id, all=false}: {value:string;onChange:(value:string)=>void;store:Props['store'];id:string;all?:boolean}) {
 return <Select id={id} labelText={all?'Filter by responsible':'Responsible'} value={value} onChange={e=>onChange(e.target.value)}>
  {all&&<SelectItem value="all" text="Anyone responsible"/>}<SelectItem value="" text="Unassigned"/>
  {['Employee','ClientContact'].flatMap(entity=>(store[entity]||[]).map(r=><SelectItem key={entity+r.id} value={entity+':'+r.id} text={model[entity].singular+': '+label(entity,r)}/>))}
 </Select>;
}
export function Cases({store,can,changed}: Props) {
 const navigate=useNavigate(), [params]=useSearchParams();
 const objectType=params.get('objectType')||'', objectId=params.get('objectId')||'';
 const filtered=!!objectType&&!!objectId;
 const selected=store[objectType]?.find(r=>r.id===objectId);
 const cases=(store.WorkItem||[]).filter(c=>c.typeCode===CASE&&(!filtered||linksOf(store,c.id).some(l=>l.target?.entity===objectType&&l.target?.id===objectId)));
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function save(e: React.FormEvent){e.preventDefault();setBusy(true);setError('');try{
  const c=await create('WorkItem',{typeCode:CASE,title:title.trim(),description:description.trim()||null});
  changed('Case created. Link related records and add tasks.');
  const query=filtered?'?objectType='+encodeURIComponent(objectType)+'&objectId='+encodeURIComponent(objectId):'';
  navigate('/cases/'+c.id+query);
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><div className="page-title"><p className="eyebrow">AD-HOC WORK</p><h1>Cases</h1><p>Keep tasks, responsibility and discussion together.</p>{filtered&&<p>Cases linked to {selected?label(objectType,selected):'the selected record'}. <Link to="/cases">Show all cases</Link></p>}</div>
  <section className="case-list" aria-label="Case list">{cases.length?cases.map(c=><article className="case-card" key={c.id}><h2><Link to={'/cases/'+c.id}>{c.title}</Link></h2><p>{c.description}</p><p>{tasksOf(store,c.id).filter(t=>t.status==='open').length} open tasks · Created {date(c.createdAt)}</p></article>):<div className="empty"><h2>No cases yet</h2><p>Create a case to organize the follow-up work.</p></div>}</section>
  {can('WorkItem','create')&&<section className="form-panel case-form"><h2>Create case</h2><ErrorMessage message={error}/><form onSubmit={save}><TextInput id="case-title" labelText="Case title" value={title} required onChange={e=>setTitle(e.target.value)}/><TextArea id="case-description" labelText="Case description (optional)" value={description} onChange={e=>setDescription(e.target.value)}/>{filtered&&<p>After creating the case, link the selected record using Related records.</p>}<Button type="submit" disabled={busy||!title.trim()}>{busy?'Creating…':'Create case'}</Button></form></section>}
 </>;
}
export function CaseDetail({store,can,changed}: Props) {
 const {id}=useParams(),[params]=useSearchParams(),item=(store.WorkItem||[]).find(c=>c.id===id&&c.typeCode===CASE);
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState<Row>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [objectType,setObjectType]=useState(params.get('objectType')||'Employee'),[objectId,setObjectId]=useState(params.get('objectId')||'');
 const [status,setStatus]=useState('all'),[assigned,setAssigned]=useState('all'),[adding,setAdding]=useState(false);
 if(!item)return <div className="page-title"><h1>Case not found</h1><Link to="/cases">Back to cases</Link></div>;
 const linked=linksOf(store,id);
 const tasks=tasksOf(store,id).filter(t=>(status==='all'||t.status===status)&&(assigned==='all'||assigneeValue(responsible(store,t))===assigned)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 async function saveCase(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await update('WorkItem',item!.id,draft);setEditing(false);changed('Case updated.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function linkRecord(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await run('WorkItem','link',{id,target:record(objectType,objectId)});setObjectId('');changed('Business record linked to the case.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><Link className="back" to="/cases">← Cases</Link><div className="page-title"><p className="eyebrow">SHARED CASE</p><h1>{item.title}</h1><p>{item.description}</p><p>Created {date(item.createdAt)} · {item.createdBy}</p>{can('WorkItem','update')&&!editing&&<Button kind="tertiary" onClick={()=>{setDraft({title:item.title,description:item.description||''});setEditing(true);}}>Edit case</Button>}</div>
 <ErrorMessage message={error}/>{editing&&<form className="form-panel case-form" onSubmit={saveCase}><TextInput id="edit-case-title" labelText="Case title" value={draft.title} required onChange={e=>setDraft({...draft,title:e.target.value})}/><TextArea id="edit-case-description" labelText="Case description (optional)" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/><div className="form-actions"><Button kind="ghost" type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel case edit</Button><Button type="submit" disabled={busy||!draft.title.trim()}>Save case</Button></div></form>}
 <section aria-label="Related records"><div className="section-heading"><h2>Related records</h2></div>{linked.length?<ul className="case-object-list">{linked.map(link=>{const {entity,id:key}=link.target||{},target=store[entity]?.find(r=>r.id===key),route=routes[entity];return <li key={link.id}><span>{model[entity]?.singular}: </span>{target&&route&&can(entity)?<Link to={'/'+route+'/'+target.id}>{label(entity,target)}</Link>:<span>{target?label(entity,target):'Record unavailable for this role'}</span>}</li>})}</ul>:<p>No related records linked yet.</p>}
 {can('WorkItem','link')&&<form className="case-link-form" onSubmit={linkRecord}><Select id="case-object-type" labelText="Record type" value={objectType} onChange={e=>{setObjectType(e.target.value);setObjectId('');}}>{objectTypes.filter(e=>can(e)).map(e=><SelectItem key={e} value={e} text={model[e].singular}/>)}</Select><Select id="case-object-record" labelText="Related record" required value={objectId} onChange={e=>setObjectId(e.target.value)}><SelectItem value="" text="Choose a record"/>{(store[objectType]||[]).map(r=><SelectItem key={r.id} value={r.id} text={label(objectType,r)}/>)}</Select><Button type="submit" disabled={busy||!objectId}>Link record</Button></form>}</section>
 <section aria-label="Case tasks"><div className="section-heading"><h2>Tasks</h2><div className="case-actions"><Button kind="ghost" onClick={()=>changed('Tasks reloaded.')}>Reload tasks</Button>{can('WorkItem','create')&&<Button onClick={()=>setAdding(true)} disabled={adding}>Add task</Button>}</div></div>
 <div className="activity-filters"><Select id="activity-status-filter" labelText="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><SelectItem value="all" text="All statuses"/><SelectItem value="open" text="Open"/><SelectItem value="completed" text="Completed"/></Select><Assignees id="activity-assignee-filter" all value={assigned} onChange={setAssigned} store={store}/></div>
 {adding&&<TaskForm caseId={id!} store={store} cancel={()=>setAdding(false)} saved={()=>{setAdding(false);changed('Task added.');}}/>}
 {tasks.length?tasks.map(t=><TaskCard key={t.id} task={t} store={store} can={can} changed={changed}/>):<div className="empty"><h3>No tasks match</h3><p>Add a task or adjust the filters.</p></div>}</section></>;
}
/** A new task under the case, or changes to one: its details, its type (reclassify), its Responsible (assign, unassign). */
function TaskForm({task,caseId,store,cancel,saved}: {task?:Row;caseId:string;store:Props['store'];cancel:()=>void;saved:()=>void}) {
 const types=(store.WorkItemType||[]).filter(t=>t.code!==CASE&&(t.active||t.code===task?.typeCode));
 const current=task&&responsible(store,task);
 const [draft,setDraft]=useState<Row>(()=>({title:task?.title||'',description:task?.description||'',typeCode:task?.typeCode??'Task'}));
 const [assigned,setAssigned]=useState(assigneeValue(current)),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{
  const details={title:draft.title.trim(),description:draft.description||null};
  let id=task?.id;
  if(task){await update('WorkItem',task.id,details);if(draft.typeCode!==task.typeCode)await run('WorkItem','reclassify',{id:task.id,type:draft.typeCode});}
  else id=(await create('WorkItem',{...details,typeCode:draft.typeCode,parentId:caseId})).id;
  if(assigned!==assigneeValue(current)){
   if(!assigned&&current)await run('Assignment','unassign',{id:current.id});
   else if(assigned){const [entity,key]=assigned.split(':');await run('Assignment','assign',{workItem:id,type:RESPONSIBLE,assignee:record(entity,key)});}
  }
  saved();
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <form className="form-panel activity-form" onSubmit={save}><h3>{task?'Edit task':'New task'}</h3><ErrorMessage message={error}/><TextInput id="activity-title" labelText="Task title" required value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/><TextArea id="activity-description" labelText="Task description (optional)" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/><Select id="activity-type" labelText="Task type" value={draft.typeCode} onChange={e=>setDraft({...draft,typeCode:e.target.value})}>{types.map(t=><SelectItem key={t.code} value={t.code} text={t.title}/>)}</Select><Assignees id="activity-assignee" value={assigned} onChange={setAssigned} store={store}/><div className="form-actions"><Button kind="ghost" type="button" disabled={busy} onClick={cancel}>Cancel task</Button><Button type="submit" disabled={busy||!draft.title.trim()}>{busy?'Saving…':'Save task'}</Button></div>{error&&<p>Your input is retained. Cancel the edit and reload tasks to use the latest version.</p>}</form>;
}
function TaskCard({task:t,store,can,changed}:Props&{task:Row}) {
 const [editing,setEditing]=useState(false),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const comments=(store.Comment||[]).filter(c=>c.about?.entity==='WorkItem'&&c.about?.id===t.id).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
 const type=(store.WorkItemType||[]).find(x=>x.code===t.typeCode);
 async function complete(){setBusy(true);setError('');try{await run('WorkItem','complete',{id:t.id});changed('Task completed.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function comment(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await run('Comment','add',{about:record('WorkItem',t.id),text:text.trim()});setText('');changed('Comment added.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <article className="activity-card" aria-label={'Task: '+t.title}><div className="section-heading"><h3>{t.title}</h3><Tag type={t.status==='completed'?'green':'blue'}>{t.status}</Tag></div><p className="activity-description">{t.description}</p><dl className="activity-meta"><div><dt>Type</dt><dd>{type?.title||t.typeCode}</dd></div><div><dt>Responsible</dt><dd>{assigneeName(responsible(store,t),store)}</dd></div><div><dt>Created</dt><dd>{date(t.createdAt)}</dd></div><div><dt>Completed</dt><dd>{date(t.completedAt)}</dd></div></dl><ErrorMessage message={error}/>
 {editing?<TaskForm task={t} caseId={t.parentId} store={store} cancel={()=>setEditing(false)} saved={()=>{setEditing(false);changed('Task updated.');}}/>:can('WorkItem','update')&&<div className="case-actions"><Button kind="tertiary" disabled={busy} onClick={()=>setEditing(true)}>Edit / Assign task</Button>{t.status==='open'&&can('WorkItem','complete')&&<Button disabled={busy} onClick={complete}>Complete task</Button>}</div>}
 <section className="activity-comments" aria-label={'Comments on '+t.title}><h4>Comments ({comments.length})</h4>{comments.map(c=><div className="activity-comment" key={c.id}><p><strong>{c.createdBy}</strong> · {date(c.createdAt)}</p><p className="comment-text">{c.text}</p></div>)}{can('Comment','add')&&<form onSubmit={comment}><TextArea id={'comment-'+t.id} labelText="Add comment" value={text} required onChange={e=>setText(e.target.value)}/><Button type="submit" size="sm" disabled={busy||!text.trim()}>Add comment</Button></form>}</section></article>;
}
