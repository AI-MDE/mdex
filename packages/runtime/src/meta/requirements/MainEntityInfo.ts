/**
 * A capability's main entity (Method 0.7.0, Entity, Location): one directly under the capability
 * (`folder` null), or the entity an entity's folder is named after, with the parts in that folder and the
 * folders inside it. `entity` is null for a folder with no spec named after it (the placement check says so).
 * `dataModel`: its logical data model page, erd-<folder>.md when split per main entity, else its capability's.
 */
export interface MainEntityInfo { entity: string | null; folder: string | null; parts: string[]; dataModel: string | null }
