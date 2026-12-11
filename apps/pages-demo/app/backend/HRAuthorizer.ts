// Who may read and decide an assignment request, beyond the grants (authorization.json): the
// coordinator sees every request; an approver only their own: the employee being assigned, the
// nominated manager, and the client contact once both internal approvals have unlocked the client
// stage (assignment-request.md, Read). Decided after the grants, never instead of them.
import { GrantAuthorizer, type Decision, type Restriction, type Principal } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;
type Entity = Parameters<GrantAuthorizer["authorize"]>[1];

const REQUEST = "AssignmentRequest";
const has = (p: Principal, role: string) => p.roles.some((r) => r.toLowerCase() === role.toLowerCase());
const is = (p: Principal, entity: string, id: unknown) => (p.records ?? []).some((r) => r.entity === entity && r.id === String(id));

export class HRAuthorizer extends GrantAuthorizer {
  authorize(principal: Principal, entity: Entity, operation: string, record?: Rec): Decision {
    const granted = super.authorize(principal, entity, operation, record);
    if (!granted.allowed || entity.name !== REQUEST || !record || operation === "create") return granted;
    return HRAuthorizer.sees(principal, record) ? granted : { allowed: false, reason: "This assignment request is not one of yours." };
  }

  restrict(principal: Principal, entity: Entity): Restriction | null {
    const base = super.restrict(principal, entity);
    if (entity.name !== REQUEST || has(principal, "projectCoordinator")) return base;
    return (record: Rec) => (!base || base(record)) && HRAuthorizer.sees(principal, record);
  }

  /** Whether the principal is a party to the request, at a stage they may see. */
  static sees(principal: Principal, request: Rec): boolean {
    if (has(principal, "projectCoordinator")) return true;
    if (is(principal, "Employee", request.employee)) return true;
    if (has(principal, "peopleManager") && is(principal, "Employee", request.manager)) return true;
    const reachedClient = request.employeeDecision === "Approved" && request.managerDecision === "Approved";
    return reachedClient && is(principal, "ClientContact", request.clientContact);
  }
}
