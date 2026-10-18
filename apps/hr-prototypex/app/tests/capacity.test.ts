import {test,expect} from 'vitest';
import {assignmentCommitment} from '../backend/ProjectAssignment';
const a={id:'new',assigns:'employee',belongsTo:'project',startDate:'2027-03-01',endDate:'2027-03-31',allocationPercent:60};
const employee={id:'employee',startDate:'2027-01-01',endDate:'2027-06-30'},project={startDate:'2027-01-01',endDate:'2027-12-31'};
const context=(others:any[]=[])=>({entity:'ProjectAssignment',get:async(name:string)=>name==='Employee'?employee:project,records:async()=>others});
test.each([
 ['40 plus 60 is accepted',{},[{...a,id:'old',allocationPercent:40}],true],
 ['100 plus 1 is refused',{allocationPercent:1},[{...a,id:'old',allocationPercent:100}],false],
 ['inclusive shared boundary is refused',{startDate:'2027-03-15'},[{...a,id:'old',endDate:'2027-03-15'}],false],
 ['outside employment is refused',{endDate:'2027-07-01'},[],false],
 ['outside project is refused',{startDate:'2026-12-31'},[],false],
 ['zero allocation is refused',{allocationPercent:0},[],false],
 ['backwards dates are refused',{startDate:'2027-03-31',endDate:'2027-03-01'},[],false],
 ['100 on one valid day is accepted',{allocationPercent:100,endDate:'2027-03-01'},[],true],
 ['nonoverlapping allocations are accepted',{},[{...a,id:'old',startDate:'2027-04-01',endDate:'2027-04-30',allocationPercent:100}],true],
] as const)('%s',async(_name,patch,others,passed)=>{
 expect(await assignmentCommitment({...a,...patch},{},context([...others]))===true).toBe(passed);
});
test('Shortening employment cannot strand an existing commitment',async()=>{
 expect(await assignmentCommitment({...employee,endDate:'2027-02-28'},{},{...context([a]),entity:'Employee'})).toMatchObject({passed:false});
});
