import React, {useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, TextInput, TextArea, Select, SelectItem, InlineNotification, Tag} from '@carbon/react';
import {model, routes, label} from '../../shared/model';
import {create, update} from './data';
type Row = Record<string, any>;
type Props = {store: Record<string, Row[]>; can: (entity: string, operation?: string) => boolean; changed: (message: string) => void};
const objectTypes = ['Employee', 'Project', 'ProjectAssignment', 'PerformanceReview', 'Client', 'ClientContact'];
const date = (value?: string) => value ? new Date(value).toLocaleString() : 'Not processed';
const ErrorMessage = ({message}: {message: string}) => message ? <InlineNotification kind="error" title="Unable to save" subtitle={message} hideCloseButton/> : null;
const assigneeValue = (a: Row) => a.assignedEmployeeId ? 'Employee:'+a.assignedEmployeeId : a.assignedContactId ? 'ClientContact:'+a.assignedContactId : '';
function assigneeName(a: Row, store: Props['store']) {
 const [entity, id] = assigneeValue(a).split(':');
 const row = store[entity]?.find(r => r.id === id);
 return !id ? 'Unassigned' : row ? label(entity, row) : 'Assignee unavailable';
}
function Assignees({value, onChange, store, id, all=false}: {value:string;onChange:(value:string)=>void;store:Props['store'];id:string;all?:boolean}) {
 return <Select id={id} labelText={all?'Filter by assignee':'Assigned to'} value={value} onChange={e=>onChange(e.target.value)}>
  {all&&<SelectItem value="all" text="All assignees"/>}<SelectItem value="" text="Unassigned"/>
  {['Employee','ClientContact'].flatMap(entity=>(store[entity]||[]).map(r=><SelectItem key={entity+r.id} value={entity+':'+r.id} text={model[entity].singular+': '+label(entity,r)}/>))}
 </Select>;
}
export function Cases({store,can,changed}: Props) {
 const navigate=useNavigate(), [params]=useSearchParams();
 const objectType=params.get('objectType')||'', objectId=params.get('objectId')||'';
 const filtered=!!objectType&&!!objectId;
 const selected=store[objectType]?.find(r=>r.id===objectId);
 const cases=(store.Case||[]).filter(c=>!filtered||(store.CaseObject||[]).some(r=>r.caseId===c.id&&r.objectType===objectType&&r.objectId===objectId));
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function save(e: React.FormEvent){e.preventDefault();setBusy(true);setError('');try{
  const c=await create('Case',{title:title.trim(),description:description.trim()||null});
  changed('Case created. Add related objects and activities.');
  const query=filtered?'?objectType='+encodeURIComponent(objectType)+'&objectId='+encodeURIComponent(objectId):'';
  navigate('/cases/'+c.id+query);
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><div className="page-title"><p className="eyebrow">AD-HOC WORK</p><h1>Cases</h1><p>Keep activities, responsibility and discussion together.</p>{filtered&&<p>Cases linked to {selected?label(objectType,selected):'the selected record'}. <Link to="/cases">Show all cases</Link></p>}</div>
  <section className="case-list" aria-label="Case list">{cases.length?cases.map(c=><article className="case-card" key={c.id}><h2><Link to={'/cases/'+c.id}>{c.title}</Link></h2><p>{c.description}</p><p>{(store.Activity||[]).filter(a=>a.caseId===c.id&&a.status==='created').length} open activities · Created {date(c.createdAt)}</p></article>):<div className="empty"><h2>No cases yet</h2><p>Create a case to organize the follow-up work.</p></div>}</section>
  {can('Case','create')&&<section className="form-panel case-form"><h2>Create case</h2><ErrorMessage message={error}/><form onSubmit={save}><TextInput id="case-title" labelText="Case title" value={title} required onChange={e=>setTitle(e.target.value)}/><TextArea id="case-description" labelText="Case description (optional)" value={description} onChange={e=>setDescription(e.target.value)}/>{filtered&&<p>After creating the case, link the selected record using Related objects.</p>}<Button type="submit" disabled={busy||!title.trim()}>{busy?'Creating…':'Create case'}</Button></form></section>}
 </>;
}
export function CaseDetail({store,can,changed}: Props) {
 const {id}=useParams(),[params]=useSearchParams(),record=(store.Case||[]).find(c=>c.id===id);
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState<Row>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [objectType,setObjectType]=useState(params.get('objectType')||'Employee'),[objectId,setObjectId]=useState(params.get('objectId')||'');
 const [status,setStatus]=useState('all'),[assigned,setAssigned]=useState('all'),[adding,setAdding]=useState(false);
 if(!record)return <div className="page-title"><h1>Case not found</h1><Link to="/cases">Back to cases</Link></div>;
 const linked=(store.CaseObject||[]).filter(r=>r.caseId===id);
 const activities=(store.Activity||[]).filter(a=>a.caseId===id&&(status==='all'||a.status===status)&&(assigned==='all'||assigneeValue(a)===assigned)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 async function saveCase(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await update('Case',record!.id,draft);setEditing(false);changed('Case updated.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function linkObject(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await create('CaseObject',{caseId:id,objectType,objectId});setObjectId('');changed('Business object linked to the case.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><Link className="back" to="/cases">← Cases</Link><div className="page-title"><p className="eyebrow">SHARED CASE</p><h1>{record.title}</h1><p>{record.description}</p><p>Created {date(record.createdAt)} · {record.createdBy}</p>{can('Case','update')&&!editing&&<Button kind="tertiary" onClick={()=>{setDraft({title:record.title,description:record.description||'',version:record.version});setEditing(true);}}>Edit case</Button>}</div>
 <ErrorMessage message={error}/>{editing&&<form className="form-panel case-form" onSubmit={saveCase}><TextInput id="edit-case-title" labelText="Case title" value={draft.title} required onChange={e=>setDraft({...draft,title:e.target.value})}/><TextArea id="edit-case-description" labelText="Case description (optional)" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/><div className="form-actions"><Button kind="ghost" type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel case edit</Button><Button type="submit" disabled={busy||!draft.title.trim()}>Save case</Button></div></form>}
 <section aria-label="Related objects"><div className="section-heading"><h2>Related objects</h2></div>{linked.length?<ul className="case-object-list">{linked.map(link=>{const target=store[link.objectType]?.find(r=>r.id===link.objectId),route=routes[link.objectType];return <li key={link.id}><span>{model[link.objectType]?.singular}: </span>{target&&route&&can(link.objectType)?<Link to={'/'+route+'/'+target.id}>{label(link.objectType,target)}</Link>:<span>{target?label(link.objectType,target):'Record unavailable for this role'}</span>}</li>})}</ul>:<p>No related objects linked yet.</p>}
 {can('CaseObject','create')&&<form className="case-link-form" onSubmit={linkObject}><Select id="case-object-type" labelText="Object type" value={objectType} onChange={e=>{setObjectType(e.target.value);setObjectId('');}}>{objectTypes.filter(e=>can(e)).map(e=><SelectItem key={e} value={e} text={model[e].singular}/>)}</Select><Select id="case-object-record" labelText="Related record" required value={objectId} onChange={e=>setObjectId(e.target.value)}><SelectItem value="" text="Choose a record"/>{(store[objectType]||[]).map(r=><SelectItem key={r.id} value={r.id} text={label(objectType,r)}/>)}</Select><Button type="submit" disabled={busy||!objectId}>Link object</Button></form>}</section>
 <section aria-label="Case activities"><div className="section-heading"><h2>Activities</h2><div className="case-actions"><Button kind="ghost" onClick={()=>changed('Activities reloaded.')}>Reload activities</Button>{can('Activity','create')&&<Button onClick={()=>setAdding(true)} disabled={adding}>Add activity</Button>}</div></div>
 <div className="activity-filters"><Select id="activity-status-filter" labelText="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><SelectItem value="all" text="All statuses"/><SelectItem value="created" text="Created"/><SelectItem value="completed" text="Completed"/></Select><Assignees id="activity-assignee-filter" all value={assigned} onChange={setAssigned} store={store}/></div>
 {adding&&<ActivityForm caseId={id!} store={store} cancel={()=>setAdding(false)} saved={()=>{setAdding(false);changed('Activity added.');}}/>}
 {activities.length?activities.map(a=><ActivityCard key={a.id} activity={a} store={store} can={can} changed={changed}/>):<div className="empty"><h3>No activities match</h3><p>Add an activity or adjust the filters.</p></div>}</section></>;
}
function ActivityForm({activity,caseId,store,cancel,saved}: {activity?:Row;caseId:string;store:Props['store'];cancel:()=>void;saved:()=>void}) {
 const [draft,setDraft]=useState<Row>(()=>({title:activity?.title||'',description:activity?.description||'',type:activity?.type??'Task'}));
 const [assigned,setAssigned]=useState(activity?assigneeValue(activity):''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');const [kind,id]=assigned.split(':');const data={...draft,title:draft.title.trim(),assignedEmployeeId:kind==='Employee'?id:null,assignedContactId:kind==='ClientContact'?id:null};try{if(activity)await update('Activity',activity.id,{...data,version:activity.version});else await create('Activity',{...data,caseId,status:'created'});saved();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <form className="form-panel activity-form" onSubmit={save}><h3>{activity?'Edit activity':'New activity'}</h3><ErrorMessage message={error}/><TextInput id="activity-title" labelText="Activity title" required value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/><TextArea id="activity-description" labelText="Activity description (optional)" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/><TextInput id="activity-type" labelText="Activity type (optional)" value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value})}/><Assignees id="activity-assignee" value={assigned} onChange={setAssigned} store={store}/><div className="form-actions"><Button kind="ghost" type="button" disabled={busy} onClick={cancel}>Cancel activity</Button><Button type="submit" disabled={busy||!draft.title.trim()}>{busy?'Saving…':'Save activity'}</Button></div>{error&&<p>Your input is retained. Cancel the edit and reload activities to use the latest version.</p>}</form>;
}
function ActivityCard({activity:a,store,can,changed}:Props&{activity:Row}) {
 const [editing,setEditing]=useState(false),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const comments=(store.ActivityComment||[]).filter(c=>c.activityId===a.id).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
 async function complete(){setBusy(true);setError('');try{await update('Activity',a.id,{status:'completed',version:a.version});changed('Activity completed.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function comment(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await create('ActivityComment',{activityId:a.id,text:text.trim()});setText('');changed('Comment added.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <article className="activity-card" aria-label={'Activity: '+a.title}><div className="section-heading"><h3>{a.title}</h3><Tag type={a.status==='completed'?'green':'blue'}>{a.status}</Tag></div><p className="activity-description">{a.description}</p><dl className="activity-meta"><div><dt>Type</dt><dd>{a.type||'—'}</dd></div><div><dt>Assigned to</dt><dd>{assigneeName(a,store)}</dd></div><div><dt>Created</dt><dd>{date(a.createdAt)}</dd></div><div><dt>Processed</dt><dd>{date(a.processedAt)}</dd></div></dl><ErrorMessage message={error}/>
 {editing?<ActivityForm activity={a} caseId={a.caseId} store={store} cancel={()=>setEditing(false)} saved={()=>{setEditing(false);changed('Activity updated.');}}/>:can('Activity','update')&&<div className="case-actions"><Button kind="tertiary" disabled={busy} onClick={()=>setEditing(true)}>Edit / Assign activity</Button>{a.status==='created'&&<Button disabled={busy} onClick={complete}>Complete activity</Button>}</div>}
 <section className="activity-comments" aria-label={'Comments on '+a.title}><h4>Comments ({comments.length})</h4>{comments.map(c=><div className="activity-comment" key={c.id}><p><strong>{c.createdBy}</strong> · {date(c.createdAt)}</p><p className="comment-text">{c.text}</p></div>)}{can('ActivityComment','create')&&<form onSubmit={comment}><TextArea id={'comment-'+a.id} labelText="Add comment" value={text} required onChange={e=>setText(e.target.value)}/><Button type="submit" size="sm" disabled={busy||!text.trim()}>Add comment</Button></form>}</section></article>;
}
