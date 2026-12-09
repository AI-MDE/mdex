/**
 * Deprecated: a subject (SubjectInfo) as the ABE it was before Method 0.7.0, its owner named `primary`.
 * CapabilityInfo's `abes` still gives it for one release; read `subjects`.
 */
export interface AbeInfo { id: string; primary: string | null; entities: string[]; dataModel: string | null }
