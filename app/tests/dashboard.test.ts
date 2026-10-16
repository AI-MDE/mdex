import {describe,it,expect} from 'vitest';
import {dashboard} from '../shared/dashboard';
const today='2026-10-15';
const employee={id:'e',employeeNumber:'E1',fullName:'Example',email:'e@example.test',jobTitle:'Consultant',startDate:'2026-07-17'};
describe('Role dashboard business measures',()=>{
 it('excludes future and ended employees, includes the final employment day and reports empty populations',()=>{
  const factors=dashboard('hrAdministrator',{Employee:[employee,{...employee,id:'last',endDate:today,email:' '},{...employee,id:'ended',endDate:'2026-10-14',email:''},{...employee,id:'future',startDate:'2026-10-16',email:''}]},today);
  expect(factors.map(f=>[f.good,f.total])).toEqual([[2,2],[1,2],[2,2]]);
  expect(factors[1].attention.map(r=>r.id)).toEqual(['last']);
  expect(factors[1].status).toBe('Missed');
  expect(dashboard('hrAdministrator',{},today).every(f=>f.status==='No applicable records')).toBe(true);
 });
 it('uses 90-day eligibility and an inclusive 90-day review window without counting future reviews or duplicate employees',()=>{
  const review={assessedEmployeeId:'e',reviewDate:'2026-07-18',strengths:'Specific example',developmentActions:' '};
  const factors=dashboard('peopleManager',{Employee:[employee,{...employee,id:'new',startDate:'2026-07-18'}],PerformanceReview:[review,review,{...review,reviewDate:'2026-10-16',developmentActions:'Future'},{...review,reviewDate:'2026-07-17',developmentActions:'Too old'}]},today);
  expect(factors.map(f=>[f.good,f.total])).toEqual([[1,1],[1,1],[0,1]]);
  expect(factors[2].attention[0].id).toBe('e');
 });
 it('partitions project horizons and requires an allocation on the relevant day, not merely any assignment',()=>{
  const project=(id:string,startDate:string,endDate='2027-01-01')=>({id,startDate,endDate});
  const factors=dashboard('projectCoordinator',{Project:[project('now','2026-10-01',today),project('week','2026-10-22'),project('month','2026-10-23'),project('edge','2026-11-14'),project('later','2026-11-15'),project('ended','2026-10-01','2026-10-14')],ProjectAssignment:[{projectId:'now',startDate:today,endDate:today,allocationPercent:1},{projectId:'week',startDate:'2026-10-23',endDate:'2026-10-24',allocationPercent:100},{projectId:'month',startDate:'2026-10-23',endDate:'2026-10-24',allocationPercent:0}]},today);
  expect(factors.map(f=>[f.good,f.total,f.status])).toEqual([[1,1,'On target'],[0,1,'At risk'],[0,2,'At risk']]);
  expect(factors[2].attention.map(r=>r.id)).toEqual(['month','edge']);
 });
 it('does not expose another role measures',()=>{
  expect(dashboard('unknown',{},today)).toEqual([]);
  expect(dashboard('hrAdministrator',{},today).every(f=>f.id.startsWith('employee-'))).toBe(true);
 });
});
