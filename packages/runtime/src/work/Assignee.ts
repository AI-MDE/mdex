// Whether an assignment's assignee is a principal: its user, a role it holds, a record that is it
// (the user-account Feature's records), or it as an agent. One rule for "my work" and for who may
// complete a process task.
import type { Principal } from "../entity/types.ts";
import type { Rec } from "../entity/types.ts";
import { TargetKind } from "./TargetKind.ts";

export class Assignee {
  static matches(principal: Principal, assignee: unknown): boolean {
    const t = (assignee ?? {}) as Rec;
    switch (t.kind) {
      case TargetKind.User: case TargetKind.Agent: return t.id === principal.id;
      case TargetKind.Role: return principal.roles.some((r) => r.toLowerCase() === String(t.id).toLowerCase());
      case TargetKind.Record: return (principal.records ?? []).some((r) => r.entity === t.entity && String(r.id) === String(t.id));
      default: return false;
    }
  }
}
