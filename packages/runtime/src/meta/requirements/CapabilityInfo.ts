import type { AbeInfo } from "./AbeInfo.ts";

export interface CapabilityInfo {
  id: string; title: string; description: string; entities: string[]; abes: AbeInfo[]; dataModel: string | null;
  /** Its use cases (use-cases/*.md), by title: the names the runtime's GET /use-cases keys them by. */
  useCases: string[];
}
