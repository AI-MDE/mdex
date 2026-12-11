// ProjectAssignment's Entity Class: the two code rules the design names on it
// (specs/design/capabilities/project-assignments/design.json). Everything a condition can say
// (end before start, allocation range) is in the design; these go through other records.
import { EntityClass, SYSTEM, type Context } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;

/** The terms a confirmed request and its assignment share. */
const TERMS: [request: string, assignment: string][] = [
  ["project", "belongsTo"], ["employee", "assigns"], ["responsibility", "responsibility"],
  ["startDate", "startDate"], ["endDate", "endDate"], ["allocationPercent", "allocationPercent"],
];

/** The highest total allocation on any day of `record`'s interval, with that day: it is reached on a day some assignment starts. */
export function peakAllocation(record: Rec, others: Rec[]): { day: string; total: number } {
  const start = String(record.startDate), end = String(record.endDate);
  const overlapping = others.filter((a) => String(a.startDate) <= end && String(a.endDate) >= start);
  const days = [start, ...overlapping.map((a) => String(a.startDate)).filter((d) => d > start && d <= end)];
  let peak = { day: start, total: 0 };
  for (const day of days) {
    const total = Number(record.allocationPercent) + overlapping
      .filter((a) => String(a.startDate) <= day && String(a.endDate) >= day)
      .reduce((sum, a) => sum + Number(a.allocationPercent), 0);
    if (total > peak.total) peak = { day, total: Math.round(total * 100) / 100 };
  }
  return peak;
}

export class ProjectAssignment extends EntityClass {
  /**
   * assignment-commitment. From an assignment (ProjectAssignment.create): within the employment and
   * the project interval, and the employee's allocation at most 100% on every day. From an employee
   * (Employee.update): the new employment dates still cover each of the employee's assignments.
   */
  async withinCommitment(record: Rec, ctx: Context) {
    if (ctx.entity === "Employee") return this.#coversAssignments(record, ctx);
    // A broken interval or allocation is the design's constraints' to refuse, by their own names.
    if (String(record.endDate) < String(record.startDate) || !(Number(record.allocationPercent) > 0)) return true;
    const employee = await ctx.tx.get("Employee", String(record.assigns));
    const project = await ctx.tx.get("Project", String(record.belongsTo));
    if (!employee || !project) this.refuse("The employee and the project must both exist.");
    const period = `${record.startDate} to ${record.endDate}`;
    if (String(record.startDate) < String(employee!.startDate) || (employee!.endDate && String(record.endDate) > String(employee!.endDate))) {
      this.refuse(`The assignment (${period}) falls outside ${employee!.fullName}'s employment (${employee!.startDate} to ${employee!.endDate ?? "ongoing"}).`);
    }
    if (String(record.startDate) < String(project!.startDate) || String(record.endDate) > String(project!.endDate)) {
      this.refuse(`The assignment (${period}) falls outside the project ${project!.name} (${project!.startDate} to ${project!.endDate}).`);
    }
    const others = (await ctx.tx.where(this.name, { assigns: record.assigns })).filter((a) => a.id !== record.id);
    const peak = peakAllocation(record, others);
    if (peak.total > 100) this.refuse(`On ${peak.day} ${employee!.fullName} would be committed to ${peak.total}%: at most 100% a day.`);
    return true;
  }

  async #coversAssignments(employee: Rec, ctx: Context) {
    for (const a of await ctx.tx.where(this.name, { assigns: employee.id })) {
      if (String(a.startDate) < String(employee.startDate) || (employee.endDate && String(a.endDate) > String(employee.endDate))) {
        this.refuse(`The assignment "${a.responsibility}" (${a.startDate} to ${a.endDate}) would fall outside the employment (${employee.startDate} to ${employee.endDate ?? "ongoing"}).`);
      }
    }
    return true;
  }

  /**
   * assignment-approval-required: an assignment is made only in the transaction that confirms an
   * assignment request with the same terms (AssignmentRequest's afterUpdate), never directly. The
   * seed, run as the system, loads the demonstration's existing commitments.
   */
  async approvedByRequest(record: Rec, ctx: Context) {
    if (ctx.principal.id === SYSTEM.principal!.id) return true;
    return ctx.tx.operations.some((o) => o.entity === "AssignmentRequest" && o.record.status === "Confirmed"
      && o.current?.status === "Client approval" && !o.record.assignment
      && TERMS.every(([r, a]) => String(o.record[r]) === String(record[a])));
  }
}
