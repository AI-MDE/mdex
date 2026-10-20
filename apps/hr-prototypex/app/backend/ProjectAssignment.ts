// Entity Class of ProjectAssignment (method/metamodel/design/entity-class.md), given to the runtime by
// app.ts. Two rules no condition can say:
//   assignment-commitment         (specs/requirements/rules/assignment-commitment.md): dates within the
//                                 employment and the project, and never over 100% on a day. Enforced
//                                 by ProjectAssignment.create, and by Employee.update (new employment
//                                 dates must still hold every assignment).
//   assignment-approval-required  a commitment is made only by a confirmed assignment request: the
//                                 approval service, as the system, never a role directly.
import { EntityClass, type Context } from "@ai-mde/runtime";

type Rec = Record<string, any>;
type Outcome = true | { passed: false; message: string };
/** The reads the commitment needs: the runtime's transaction, or the approval service's own SQL (assignment-requests.mjs). */
type Reads = { entity: string; get(entity: string, id: string): Promise<Rec | undefined>; records(entity: string): Promise<Rec[]> };

const refuse = (message: string): Outcome => ({ passed: false, message });

/** assignment-commitment, on its own, so the approval service checks the same rule before it confirms. */
export async function assignmentCommitment(record: Rec, _input: Rec, context: Reads): Promise<Outcome> {
  return context.entity === "Employee" ? employmentKeepsAssignments(record, context) : assignmentFits(record, context);
}

export class ProjectAssignment extends EntityClass {
  /** The rule assignment-commitment, as the runtime calls it: `(record, ctx)`. */
  assignmentCommitment(record: Rec, ctx: Context): Promise<Outcome> {
    return assignmentCommitment(record, ctx.input, { entity: ctx.entity, get: (entity, id) => ctx.tx.get(entity, id), records: (entity) => ctx.tx.records(entity) });
  }

  /**
   * The rule assignment-approval-required: the generic create is not a way round the approvals. The
   * system makes commitments (a confirmed request, the seed); no role does.
   */
  approvalRequired(_record: Rec, ctx: Context): Outcome {
    return ctx.principal.id === "System" ? true : refuse("Submit an assignment request and obtain all three approvals.");
  }
}

// A new assignment: its dates in order and inside the employment and the project, its allocation
// above zero and at most 100, and on no day the employee's allocations over 100%.
async function assignmentFits(a: Rec, context: Reads): Promise<Outcome> {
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
async function employmentKeepsAssignments(employee: Rec, context: Reads): Promise<Outcome> {
  const stranded = (await context.records("ProjectAssignment"))
    .filter((x) => x.assigns === employee.id && (x.startDate < employee.startDate || (employee.endDate && x.endDate > employee.endDate)));
  return stranded.length ? refuse("These employment dates would invalidate an existing assignment.") : true;
}
