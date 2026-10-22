// The Claim's own code: its custom operation verifyCoverage (the design's Claim.verifyCoverage),
// which the claim's process calls as a service task, through the API, as the process engine's user.
import { EntityClass } from "@ai-mde/runtime";
import type { Context } from "@ai-mde/runtime";

/** The largest amount a policy covers in this test bed. */
const COVERED_UP_TO = 50_000;

export class Claim extends EntityClass {
  /** Whether the policy covers the claimed amount: recorded on the claim, and answered (`{ covered }`) for the process's gateway. */
  async verifyCoverage(current: Record<string, unknown>, ctx: Context): Promise<{ covered: boolean }> {
    const covered = Number(current.amount) <= COVERED_UP_TO;
    await this.update(current, { covered }, ctx);
    return { covered };
  }
}
