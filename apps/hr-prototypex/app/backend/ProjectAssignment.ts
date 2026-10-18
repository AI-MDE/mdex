// Entity Class of ProjectAssignment (method/metamodel/design/entity-class.md), given to the runtime by
// app.ts: the assignment commitment,
// which no condition can say (specs/requirements/rules/assignment-commitment.md). The runtime calls
// it for the operations that enforce the rule: ProjectAssignment.create, and Employee.update.
type Rec = Record<string, any>;
type Context = { entity: string; operation?: string; records(entity: string): Promise<Rec[]>; get(entity: string, id: string): Promise<Rec | undefined> };
type Outcome = true | { passed: false; message: string };

const refuse = (message: string): Outcome => ({ passed: false, message });

// New commitments are written only by the local confirmation transaction. The generic
// runtime Create endpoint must not allow any demo role to skip the approval process.
export function approvalRequired(): Outcome {return refuse('Submit an assignment request and obtain all three approvals.');}

export async function assignmentCommitment(record: Rec, _input: Rec, context: Context): Promise<Outcome> {
  return context.entity === "Employee" ? employmentKeepsAssignments(record, context) : assignmentFits(record, context);
}

// A new assignment: its dates in order and inside the employment and the project, its allocation
// above zero and at most 100, and on no day the employee's allocations over 100%.
async function assignmentFits(a: Rec, context: Context): Promise<Outcome> {
  if (a.endDate < a.startDate) return refuse("The assignment cannot end before it starts.");
  const employee = await context.get("Employee", a.assigns);
  const project = await context.get("Project", a.belongsTo);
  if (employee && (a.startDate < employee.startDate || (employee.endDate && a.endDate > employee.endDate))) return refuse("The assignment dates must fall within the employee's employment.");
  if (project && (a.startDate < project.startDate || a.endDate > project.endDate)) return refuse("The assignment dates must fall within the project's dates.");
  const share = Number(a.allocationPercent);
  if (!(share > 0 && share <= 100)) return refuse("Allocation must be greater than zero and no more than 100%.");
  // The days a total can change: the new assignment's start, and each overlapping one's start within it.
  const overlapping = (await context.records("ProjectAssignment"))
    .filter((x) => x.assigns === a.assigns && x.id !== a.id && x.startDate <= a.endDate && x.endDate >= a.startDate);
  const days = new Set([a.startDate, ...overlapping.map((x) => x.startDate).filter((d) => d >= a.startDate && d <= a.endDate)]);
  for (const day of days) {
    const total = overlapping.filter((x) => x.startDate <= day && x.endDate >= day).reduce((sum, x) => sum + Number(x.allocationPercent), share);
    if (total > 100.000001) return refuse(`Allocation would total ${total}% on ${day}. Reduce the percentage or change the dates.`);
  }
  return true;
}

// An employee's new employment dates must still hold every one of their assignments.
async function employmentKeepsAssignments(employee: Rec, context: Context): Promise<Outcome> {
  const stranded = (await context.records("ProjectAssignment"))
    .filter((x) => x.assigns === employee.id && (x.startDate < employee.startDate || (employee.endDate && x.endDate > employee.endDate)));
  return stranded.length ? refuse("These employment dates would invalidate an existing assignment.") : true;
}
