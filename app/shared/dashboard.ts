// Snapshot measures use only records already authorized for the selected role.
type Row = Record<string, any>;
export type Store = Record<string, Row[]>;
export type Factor = {
 id: string; title: string; entity: string; description: string; target: string;
 total: number; good: number; status: 'On target' | 'At risk' | 'Missed' | 'No applicable records';
 attention: Row[]; action: string; parameter: string; actionLabel: string;
};
const present = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const day = (s: string) => Date.parse(s + 'T00:00:00Z');
const days = (a: string, b: string) => (day(a) - day(b)) / 86400000;
export const todayUTC = () => new Date().toISOString().slice(0, 10);
const active = (r: Row, today: string) => r.startDate <= today && (!r.endDate || r.endDate >= today);

export function dashboard(role: string, store: Store, today = todayUTC()): Factor[] {
 const employees = (store.Employee || []).filter(r => active(r, today));
 function factor(id: string, title: string, entity: string, rows: Row[], good: (r: Row) => boolean,
   description: string, action: string, parameter: string, actionLabel: string, warningOnly = false): Factor {
  const attention = rows.filter(r => !good(r));
  return {id, title, entity, description, target: '100%', total: rows.length, good: rows.length - attention.length,
   status: !rows.length ? 'No applicable records' : !attention.length ? 'On target' : warningOnly ? 'At risk' : 'Missed',
   attention, action, parameter, actionLabel};
 }
 if (role === 'hrAdministrator') return [
  factor('employee-identity', 'Recognizable employee records', 'Employee', employees,
   r => present(r.employeeNumber) && present(r.fullName), 'Active employees with an employee number and full name today.',
   'correct-employee-details', 'record', 'Correct this record'),
  factor('employee-contact', 'Reachable colleagues', 'Employee', employees,
   r => present(r.email), 'Active employees with a recorded work email today. This checks presence, not delivery.',
   'correct-employee-details', 'record', 'Correct this record'),
  factor('employee-role', 'Clear employment context', 'Employee', employees,
   r => present(r.jobTitle), 'Active employees with a recorded job title today. Accuracy still needs HR judgement.',
   'correct-employee-details', 'record', 'Correct this record')
 ];
 if (role === 'peopleManager') {
  const eligible = employees.filter(r => days(today, r.startDate) >= 90);
  const recent = (r: Row) => (store.PerformanceReview || []).filter(v => v.assessedEmployeeId === r.id &&
   v.reviewDate <= today && days(today, v.reviewDate) < 90);
  return [
   factor('discussion-recency', 'Regular performance conversations', 'Employee', eligible,
    r => recent(r).length > 0, 'Active employees employed for at least 90 days with a discussion in the last 90 calendar days, including today.',
    'record-performance-discussion', 'employee', 'Record a discussion'),
   factor('discussion-strengths', 'Recognized strengths', 'Employee', eligible,
    r => recent(r).some(v => present(v.strengths)), 'Eligible employees with strengths recorded in at least one discussion in the same 90-day window.',
    'record-performance-discussion', 'employee', 'Record a discussion'),
   factor('discussion-development', 'Documented development steps', 'Employee', eligible,
    r => recent(r).some(v => present(v.developmentActions)), 'Eligible employees with development actions recorded in the same 90-day window. Completion is not tracked.',
    'record-performance-discussion', 'employee', 'Record a discussion')
  ];
 }
 if (role === 'projectCoordinator') {
  const projects = store.Project || [], assignments = store.ProjectAssignment || [];
  const covered = (p: Row, date: string) => assignments.some(a => a.projectId === p.id && a.startDate <= date &&
   a.endDate >= date && Number(a.allocationPercent) > 0);
  return [
   factor('delivery-today', 'Support current delivery', 'Project', projects.filter(p => active(p, today)),
    p => covered(p, today), 'Projects running today with at least one positive allocation covering today. This is presence of support, not staffing sufficiency.',
    'assign-employee-to-project', 'project', 'Plan an assignment'),
   factor('starts-week', 'Prepare imminent starts', 'Project', projects.filter(p => days(p.startDate, today) > 0 && days(p.startDate, today) <= 7),
    p => covered(p, p.startDate), 'Projects starting in 1–7 calendar days with at least one positive allocation covering their first day.',
    'assign-employee-to-project', 'project', 'Plan an assignment', true),
   factor('starts-month', 'Plan the next delivery wave', 'Project', projects.filter(p => days(p.startDate, today) > 7 && days(p.startDate, today) <= 30),
    p => covered(p, p.startDate), 'Projects starting in 8–30 calendar days with at least one positive allocation covering their first day.',
    'assign-employee-to-project', 'project', 'Plan an assignment', true)
  ];
 }
 return [];
}
