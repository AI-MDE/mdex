import type { AbeInfo } from "./AbeInfo.ts";
import type { MainEntityInfo } from "./MainEntityInfo.ts";

export interface CapabilityInfo {
  id: string; title: string; description: string; entities: string[]; dataModel: string | null;
  /** Its main entities, each with its parts (Method 0.7.0, Entity, Location). */
  mainEntities: MainEntityInfo[];
  /** Deprecated: its entities' folders as ABEs (the folder's entity as `primary`), for one release. */
  abes: AbeInfo[];
  /** Its use cases (use-cases/*.md), by title: the names the runtime's GET /use-cases keys them by. */
  useCases: string[];
}
