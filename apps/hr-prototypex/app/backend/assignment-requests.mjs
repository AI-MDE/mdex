import {randomUUID} from 'node:crypto';
import {assignmentCommitment} from './ProjectAssignment.ts';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const fields=['projectId','employeeId','managerId','clientContactId','responsibility','startDate','endDate','allocationPercent','rate','currency','rateBasis'];
const snake=s=>s.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const camel=s=>s.replace(/_([a-z])/g,(_,c)=>c.toUpperCase());
const view=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[camel(k),k==='history'?JSON.parse(v):v instanceof Date?v.toISOString().slice(0,10):v]));
const roles=['projectCoordinator','employee','peopleManager','clientApprover'];
const identity=(role,actor)=>{if(!roles.includes(role))fail(403,'Choose an assignment role.');if(role!=='projectCoordinator'&&!UUID.test(actor||''))fail(403,'Choose the person acting in this demo.');};
const visible=(r,role,actor)=>role==='projectCoordinator'||(role==='employee'&&r.employeeId===actor)||(role==='peopleManager'&&r.managerId===actor)||(role==='clientApprover'&&r.clientContactId===actor&&r.status!=='Internal approval');
function validate(input){
 for(const k of fields)if(input[k]===undefined||input[k]===null||String(input[k]).trim()==='')fail(400,`${k} is required.`);
 for(const k of ['projectId','employeeId','managerId','clientContactId'])if(!UUID.test(input[k]))fail(400,`Invalid ${k}.`);
 for(const k of ['startDate','endDate'])if(!/^\d{4}-\d{2}-\d{2}$/.test(input[k])||new Date(input[k]).toISOString().slice(0,10)!==input[k])fail(400,`Invalid ${k}.`);
 if(input.endDate<input.startDate)fail(422,'End date cannot precede start date.');
 if(input.managerId===input.employeeId)fail(422,'The employee and manager must be different people.');
 if(!Number.isFinite(Number(input.rate))||Number(input.rate)<=0||Number(input.rate)>9999999999.99||!/^[A-Z]{3}$/.test(input.currency)||!['hour','day'].includes(input.rateBasis))fail(400,'Enter a positive rate, three-letter currency and hourly or daily basis.');
 if(!Number.isFinite(Number(input.allocationPercent))||Number(input.allocationPercent)<=0||Number(input.allocationPercent)>100)fail(400,'Allocation must be greater than zero and no more than 100%.');
 if(String(input.responsibility).trim().length>500)fail(400,'Responsibility is too long.');
}

/** Local demo service. One request row owns all three decisions and its immutable history.
 * PostgreSQL row/table locks serialize confirmation with other runtime assignment writes.
 * Demo identities are explicitly selected, not production authentication. */
export function assignmentRequests(pool){
 async function transaction(fn){const db=await pool.connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
 async function references(db,r){
  const [employee,manager,project,contact]=await Promise.all([
   db.query('SELECT * FROM employees WHERE id=$1',[r.employeeId]),db.query('SELECT id FROM employees WHERE id=$1',[r.managerId]),
   db.query('SELECT * FROM projects WHERE id=$1',[r.projectId]),db.query('SELECT * FROM client_contacts WHERE id=$1',[r.clientContactId])]);
  if(!employee.rowCount||!manager.rowCount||!project.rowCount||!contact.rowCount)fail(422,'An employee, manager, project or contact no longer exists.');
  if(contact.rows[0].project_id!==r.projectId||contact.rows[0].client_id!==project.rows[0].client_id)fail(422,'The contact must belong to this project and its client.');
  return {employee:view(employee.rows[0]),project:view(project.rows[0])};
 }
 async function capacity(db,r,refs){
  const assignments=(await db.query('SELECT * FROM project_assignments WHERE employee_id=$1',[r.employeeId])).rows.map(view).map(a=>({...a,assigns:a.employeeId,belongsTo:a.projectId}));
  const outcome=await assignmentCommitment({...r,assigns:r.employeeId,belongsTo:r.projectId},{},{entity:'ProjectAssignment',get:async name=>name==='Employee'?refs.employee:refs.project,records:async()=>assignments});
  if(outcome!==true)fail(422,outcome.message);
 }
 return {
  async options(role){if(!roles.includes(role))fail(403,'Choose an assignment role.');const [employees,projects,contacts]=await Promise.all([pool.query('SELECT id, full_name AS name FROM employees ORDER BY full_name'),pool.query('SELECT id,name FROM projects ORDER BY name'),pool.query('SELECT id,name,project_id AS "projectId" FROM client_contacts ORDER BY name')]);return {employees:employees.rows,projects:projects.rows,contacts:contacts.rows};},
  async list(role,actor){identity(role,actor);const rows=(await pool.query('SELECT * FROM assignment_requests ORDER BY id')).rows.map(view);return rows.filter(r=>visible(r,role,actor));},
  async submit(input,role){
   if(role!=='projectCoordinator')fail(403,'Only the project coordinator can submit a request.');
   validate(input);
   return transaction(async db=>{const refs=await references(db,input);await capacity(db,input,refs);
    const id=randomUUID(),history=[{at:new Date().toISOString(),actor:'projectCoordinator',action:'Submitted',status:'Internal approval',terms:Object.fromEntries(fields.map(k=>[k,input[k]]))}];
    const keys=['id',...fields.map(snake),'status','history'];const values=[id,...fields.map(k=>input[k]),'Internal approval',JSON.stringify(history)];
    return view((await db.query(`INSERT INTO assignment_requests (${keys.join(',')}) VALUES (${values.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,values)).rows[0]);});
  },
  async decide(id,input,role,actor){
   identity(role,actor);if(!UUID.test(id))fail(400,'Invalid request.');
   if(!['approve','reject','cancel'].includes(input.decision))fail(400,'Choose approve, reject or cancel.');
   const comment=String(input.comment||'').trim();if(comment.length>4000)fail(400,'Comment is too long.');
   return transaction(async db=>{
    const found=await db.query('SELECT * FROM assignment_requests WHERE id=$1 FOR UPDATE',[id]);if(!found.rowCount)fail(404,'Request not found.');
    const r=view(found.rows[0]);if(!visible(r,role,actor))fail(403,'This request is not assigned to you.');
    if(Number(input.version)!==r.version)fail(409,'This request changed. Refresh it before deciding.');
    if(['Confirmed','Rejected','Cancelled'].includes(r.status))fail(409,'This request is already closed.');
    let field,action;
    if(input.decision==='cancel'){if(role!=='projectCoordinator')fail(403,'Only the coordinator can cancel.');r.status='Cancelled';action='Cancelled';}
    else {
     field=role==='employee'?'employeeDecision':role==='peopleManager'?'managerDecision':role==='clientApprover'?'clientDecision':null;
     if(!field)fail(403,'The coordinator cannot approve on behalf of an approver.');
     if(field==='clientDecision'&&r.status!=='Client approval')fail(409,'Employee and manager must both approve first.');
     if(field!=='clientDecision'&&r.status!=='Internal approval')fail(409,'Internal approvals are already complete.');
     if(r[field]!=='Pending')fail(409,'Your decision is already recorded.');
     if((role==='employee'||input.decision==='reject')&&!comment)fail(400,'Please add comments to this decision.');
     r[field]=input.decision==='approve'?'Approved':'Rejected';action=role+' '+r[field].toLowerCase();
     if(input.decision==='reject')r.status='Rejected';
     else if(field==='clientDecision'){
      if(input.agreeTerms!==true)fail(400,'Confirm the rate and start date before approving.');
      // Serialize against runtime writes, including employee/project changes, before final validation.
      await db.query('LOCK TABLE employees, projects, project_assignments, client_contacts IN SHARE ROW EXCLUSIVE MODE');
      await capacity(db,r,await references(db,r));
      r.assignmentId=randomUUID();
      await db.query('INSERT INTO project_assignments(id,project_id,employee_id,responsibility,start_date,end_date,allocation_percent) VALUES($1,$2,$3,$4,$5,$6,$7)',[r.assignmentId,r.projectId,r.employeeId,r.responsibility,r.startDate,r.endDate,r.allocationPercent]);
      r.status='Confirmed';
     }else if(r.employeeDecision==='Approved'&&r.managerDecision==='Approved')r.status='Client approval';
    }
    r.history.push({at:new Date().toISOString(),actor:actor||role,role,action,comment,status:r.status,version:r.version+1,...(field==='clientDecision'&&input.decision==='approve'?{agreedRate:r.rate,currency:r.currency,rateBasis:r.rateBasis,agreedStartDate:r.startDate}:{})});
    return view((await db.query('UPDATE assignment_requests SET status=$2, employee_decision=$3,manager_decision=$4,client_decision=$5,history=$6,assignment_id=$7,version=version+1 WHERE id=$1 RETURNING *',[id,r.status,r.employeeDecision,r.managerDecision,r.clientDecision,JSON.stringify(r.history),r.assignmentId||null])).rows[0]);
   });
  }
 };
}
