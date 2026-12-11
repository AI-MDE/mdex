// AssignmentRequest's Entity Class (specs/design/capabilities/project-assignments/design.json).
// The design gives its states, its constraints and the rules each operation enforces; this class
// gives what no condition can say:
//   - create opens the employee and manager decisions together and starts the history;
//   - update records one named decision ({ version, stage, decision, comments, agreedTerms }), not a
//     patch of attributes: the decision, the resulting status and a history entry are worked out
//     here, then the base update merges, checks the rules (request-open, assignment-approval-sequence)
//     and the version, and writes;
//   - the client's approval confirms: in the same transaction, the ProjectAssignment is created
//     (ProjectAssignment.create, which rechecks references, dates and capacity) and linked.
import { EntityClass, type Context } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;

export const RequestStatus = {
  InternalApproval: "Internal approval", ClientApproval: "Client approval", Confirmed: "Confirmed", Rejected: "Rejected", Cancelled: "Cancelled",
} as const;
export const Stage = { Employee: "employee", Manager: "manager", Client: "client", Coordinator: "coordinator" } as const;
export const Decision = { Pending: "Pending", Approved: "Approved", Rejected: "Rejected", Cancelled: "Cancelled" } as const;

const OPEN: string[] = [RequestStatus.InternalApproval, RequestStatus.ClientApproval];
/** The attribute each approver's decision is kept in. */
const DECISION_OF: Record<string, string> = { [Stage.Employee]: "employeeDecision", [Stage.Manager]: "managerDecision", [Stage.Client]: "clientDecision" };
/** What a decision may send; anything else would be an edit of the terms or the history. */
const DECISION_INPUTS = ["version", "stage", "decision", "comments", "agreedTerms"];
/** The terms the client agrees explicitly. */
const AGREED_TERMS = ["rate", "currency", "rateBasis", "startDate"];
const TERMS = ["responsibility", "startDate", "endDate", "allocationPercent", "rate", "currency", "rateBasis"];

const hasRole = (ctx: Context, role: string) => ctx.principal.roles.some((r) => r.toLowerCase() === role.toLowerCase());
const isRecord = (ctx: Context, entity: string, id: unknown) => (ctx.principal.records ?? []).some((r) => r.entity === entity && r.id === String(id));
const termsOf = (record: Rec) => Object.fromEntries(TERMS.map((t) => [t, record[t]]));

export function historyOf(record: Rec): Rec[] {
  try { const parsed = JSON.parse(String(record.history ?? "[]")); return Array.isArray(parsed) ? parsed : []; }
  catch { return []; }
}

export class AssignmentRequest extends EntityClass {
  /** Submitted: internal approval, every decision pending, the history begun; nothing else the caller sends about them counts. */
  async beforeCreate(record: Rec, ctx: Context) {
    record.status = RequestStatus.InternalApproval;
    record.employeeDecision = record.managerDecision = record.clientDecision = Decision.Pending;
    delete record.assignment;
    record.history = JSON.stringify([this.#entry(ctx, { action: "Submitted", status: record.status, terms: termsOf(record) })]);
    await super.beforeCreate(record, ctx);
  }

  /** One named decision, as the change to the record it makes; the rules then judge it. */
  async update(current: Rec, _patch: Rec, ctx: Context): Promise<Rec> {
    return super.update(current, this.#decided(current, ctx), ctx);
  }

  /** On confirmation, the capacity commitment, in this transaction, linked from the request. */
  async afterUpdate(record: Rec, ctx: Context) {
    if (record.status === RequestStatus.Confirmed && ctx.current?.status === RequestStatus.ClientApproval) {
      const assignment = await ctx.tx.run("ProjectAssignment", "create", { data: {
        belongsTo: record.project, assigns: record.employee, responsibility: record.responsibility,
        startDate: record.startDate, endDate: record.endDate, allocationPercent: record.allocationPercent,
      } }) as Rec;
      record.assignment = assignment.id;
      await this.write(record, ctx.derive({ current: { ...record } }), "update");
    }
    await super.afterUpdate(record, ctx);
  }

  /** The change a decision makes: the approver's decision, the status it leads to, and its history entry. A malformed decision changes nothing, and the rule refuses it. */
  #decided(current: Rec, ctx: Context): Rec {
    const { stage, decision } = ctx.input as { stage?: string; decision?: string };
    const field = stage ? DECISION_OF[stage] : undefined;
    const cancel = stage === Stage.Coordinator && decision === Decision.Cancelled;
    if (!cancel && !(field && (decision === Decision.Approved || decision === Decision.Rejected))) return {};
    const patch: Rec = field ? { [field]: decision } : {};
    const next = { ...current, ...patch };
    patch.status = cancel ? RequestStatus.Cancelled
      : decision === Decision.Rejected ? RequestStatus.Rejected
      : stage === Stage.Client ? RequestStatus.Confirmed
      : next.employeeDecision === Decision.Approved && next.managerDecision === Decision.Approved ? RequestStatus.ClientApproval
      : current.status;
    const confirmed = patch.status === RequestStatus.Confirmed;
    patch.history = JSON.stringify([...historyOf(current), this.#entry(ctx, {
      action: cancel ? "Cancelled" : `${stage} ${String(decision).toLowerCase()}`, stage, decision,
      comments: String(ctx.input.comments ?? "").trim() || undefined, status: patch.status,
      ...(confirmed ? { agreedTerms: Object.fromEntries(AGREED_TERMS.map((t) => [t, current[t]])) } : {}),
    })]);
    return patch;
  }

  #entry(ctx: Context, fields: Rec): Rec {
    return { at: new Date().toISOString(), actor: ctx.principal.name, actorId: ctx.principal.id, ...fields };
  }

  // ---- the code rules ----

  /** request-currency */
  currencyCode(record: Rec) {
    return /^[A-Z]{3}$/.test(String(record.currency ?? ""));
  }

  /** request-contact-on-project: the contact has its role on this project, for the project's client. */
  async contactOnProject(record: Rec, ctx: Context) {
    const contact = await ctx.tx.get("ClientContact", String(record.clientContact));
    const project = await ctx.tx.get("Project", String(record.project));
    return !!contact && !!project && String(contact.worksWith) === String(project.id) && String(contact.represents) === String(project.deliversWorkFor);
  }

  /** request-open: a confirmed, rejected or cancelled request takes no further decision. */
  requestOpen(_record: Rec, ctx: Context) {
    return OPEN.includes(String(ctx.current?.status));
  }

  /** assignment-approval-sequence: who may decide what, when, and with what. */
  approvalSequence(_record: Rec, ctx: Context) {
    const current = ctx.current!, input = ctx.input;
    const edited = Object.keys(input).filter((k) => !DECISION_INPUTS.includes(k));
    if (edited.length) this.refuse(`Only a decision is recorded: ${edited.join(", ")} cannot be changed. A changed proposal is cancelled and submitted again.`);
    if (input.version === undefined || input.version === null || input.version === "") this.refuse("Send the version of the request you read with your decision.");
    const { stage, decision } = input as { stage?: string; decision?: string };
    const comments = String(input.comments ?? "").trim();
    if (!Object.values(Decision).includes(decision as never) || decision === Decision.Pending) this.refuse("The decision is Approved, Rejected or Cancelled.");
    if (stage === Stage.Coordinator) {
      if (decision !== Decision.Cancelled) this.refuse("The coordinator cancels a pending request; the approvers approve or reject it.");
      if (!hasRole(ctx, "projectCoordinator")) this.refuse("Only the project coordinator cancels a request.");
      return true;
    }
    if (decision === Decision.Cancelled) this.refuse("Only the project coordinator cancels a request.");
    switch (stage) {
      case Stage.Employee:
        if (!isRecord(ctx, "Employee", current.employee)) this.refuse("Only the employee being assigned decides the employee stage.");
        break;
      case Stage.Manager:
        if (!hasRole(ctx, "peopleManager") || !isRecord(ctx, "Employee", current.manager)) this.refuse("Only the nominated manager decides the manager stage.");
        break;
      case Stage.Client:
        if (!isRecord(ctx, "ClientContact", current.clientContact)) this.refuse("Only the selected client contact decides the client stage.");
        break;
      default:
        this.refuse("The stage is employee, manager, client or coordinator.");
    }
    if (current[DECISION_OF[stage!]] !== Decision.Pending) this.refuse(`The ${stage} decision is already recorded: each approver decides once.`);
    if (stage === Stage.Client && current.status !== RequestStatus.ClientApproval) this.refuse("The client decides only after the employee and the manager have both approved.");
    if (stage !== Stage.Client && current.status !== RequestStatus.InternalApproval) this.refuse("The employee and the manager decide while the request is in internal approval.");
    if (!comments && stage === Stage.Employee) this.refuse("The employee's decision needs comments.");
    if (!comments && decision === Decision.Rejected) this.refuse("A rejection needs comments.");
    if (stage === Stage.Client && decision === Decision.Approved) {
      const agreed = (input.agreedTerms ?? {}) as Rec;
      const same = (t: string) => (t === "rate" ? Number(agreed[t]) === Number(current[t]) : String(agreed[t] ?? "") === String(current[t] ?? ""));
      const missing = AGREED_TERMS.filter((t) => !same(t));
      if (missing.length) this.refuse(`Approve by agreeing the recorded terms explicitly (${missing.join(", ")} not agreed): ${current.rate} ${current.currency} per ${current.rateBasis}, starting ${current.startDate}.`);
    }
    return true;
  }
}
