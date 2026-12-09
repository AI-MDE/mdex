// Capabilities and their entities, as the runtime's clients need them (Method 0.7.0: Entity, Location;
// Capability). A capability is a folder under specs/requirements/capabilities/ with its overview.md. Its
// entities are under it: their specs directly in its folder, and an entity with parts in a folder of its
// own named after it (<capability>/<entity>/: its spec and its parts', a part with parts in a folder inside;
// its events/ holds its business events). use-cases/, business-rules/, events/ and workflows/ directly in a
// capability hold no entities. An ABE folder (before 0.7.0) is an entity's folder. A capability's entities
// are those under it, then any its overview links under ## Entities (## ABEs before 0.7.0) from elsewhere
// (applications with their entities in requirements/entities/ list them there).
// Its data model page is diagrams/erd-<capability>.md when there is one, else erd.md.
import fs from "node:fs";
import path from "node:path";
import type { AbeInfo } from "./AbeInfo.ts";
import type { CapabilityInfo } from "./CapabilityInfo.ts";
import type { MainEntityInfo } from "./MainEntityInfo.ts";

export type { AbeInfo, CapabilityInfo, MainEntityInfo };

/** Folders directly inside a capability that hold no entities. */
export const CAPABILITY_RESERVED_FOLDERS = new Set(["use-cases", "business-rules", "events", "workflows"]);

const subfolders = (dir: string) => (fs.existsSync(dir)
  ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name)
  : []);

/**
 * Every folder that holds entity specs: each capability's own (`folder` null), and its entities' folders at
 * any depth, each with the folder directly under the capability it is inside (`folder`: the main entity's).
 */
export function entityFolders(requirementsDir: string): { capability: string; folder: string | null; dir: string }[] {
  const root = path.join(requirementsDir, "capabilities");
  const inside = (dir: string): string[] => [dir, ...subfolders(dir).filter((n) => n.toLowerCase() !== "events").flatMap((n) => inside(path.join(dir, n)))];
  const out: { capability: string; folder: string | null; dir: string }[] = [];
  for (const capability of subfolders(root)) {
    const capDir = path.join(root, capability);
    out.push({ capability, folder: null, dir: capDir });
    for (const folder of subfolders(capDir).filter((n) => !CAPABILITY_RESERVED_FOLDERS.has(n.toLowerCase()))) {
      for (const dir of inside(path.join(capDir, folder))) out.push({ capability, folder, dir });
    }
  }
  return out.sort((a, b) => a.dir.localeCompare(b.dir));
}

/** Deprecated: the entities' folders directly under each capability (the ABEs before Method 0.7.0). */
export function abeFolders(requirementsDir: string): { capability: string; abe: string; dir: string }[] {
  const root = path.join(requirementsDir, "capabilities");
  return subfolders(root).flatMap((capability) => subfolders(path.join(root, capability))
    .filter((n) => !CAPABILITY_RESERVED_FOLDERS.has(n.toLowerCase()))
    .map((abe) => ({ capability, abe, dir: path.join(root, capability, abe) })))
    .sort((a, b) => a.dir.localeCompare(b.dir));
}

function section(text: string, heading: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (start < 0) return "";
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join("\n");
}

const posix = (p: string) => p.split(path.sep).join("/");
const same = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/**
 * `requirementsDir` is specs/requirements; `entityFiles` maps each entity's name to its spec file;
 * `projectDir` makes the data model paths project-relative. Capabilities are ordered by title.
 */
export function loadCapabilities(requirementsDir: string, entityFiles: Map<string, string>, projectDir: string): CapabilityInfo[] {
  const root = path.join(requirementsDir, "capabilities");
  if (!fs.existsSync(root)) return [];
  const byFile = new Map([...entityFiles].map(([name, file]) => [path.resolve(file).toLowerCase(), name]));
  const diagrams = path.join(requirementsDir, "diagrams");
  const page = (file: string) => (fs.existsSync(file) ? posix(path.relative(projectDir, file)) : null);
  const folders = entityFolders(requirementsDir);
  const byName = (x: string, y: string) => x.localeCompare(y);
  const result: CapabilityInfo[] = [];
  for (const capability of subfolders(root)) {
    const capDir = path.join(root, capability);
    const overview = path.join(capDir, "overview.md");
    const text = fs.existsSync(overview) ? fs.readFileSync(overview, "utf8").replace(/\r\n/g, "\n") : "";
    const mine = folders.filter((f) => f.capability === capability);
    const inDirs = (dirs: string[]) => [...entityFiles].filter(([, file]) => dirs.some((d) => same(path.dirname(file), d))).map(([name]) => name);
    const capabilityModel = page(path.join(diagrams, `erd-${capability}.md`));
    // Its main entities: those directly in its folder, and each entity's folder's (the entity it is named after), with its parts.
    const direct: MainEntityInfo[] = inDirs([capDir]).sort(byName).map((entity) => ({ entity, folder: null, parts: [], dataModel: capabilityModel }));
    const owned: MainEntityInfo[] = [...new Set(mine.map((f) => f.folder).filter((f): f is string => !!f))].sort().map((folder) => {
      const names = inDirs(mine.filter((f) => f.folder === folder).map((f) => f.dir));
      const entity = names.find((n) => same(path.dirname(entityFiles.get(n)!), path.join(capDir, folder)) && path.basename(entityFiles.get(n)!, ".md").toLowerCase() === folder.toLowerCase()) ?? null;
      return { entity, folder, parts: names.filter((n) => n !== entity).sort(byName), dataModel: page(path.join(diagrams, `erd-${folder}.md`)) ?? capabilityModel };
    });
    const mainEntities = [...direct, ...owned];
    if (!text && !mainEntities.length) continue;
    const title = text.match(/^---\n[\s\S]*?^title:\s*(.+)$[\s\S]*?\n---/m)?.[1].trim() || text.match(/^# (.+)$/m)?.[1].trim() || capability;
    const purpose = section(text, "Purpose").split(/\n\s*\n/).map((p) => p.trim()).find(Boolean) || "";
    const entities = mainEntities.flatMap((m) => [...(m.entity ? [m.entity] : []), ...m.parts]);
    for (const m of (section(text, "Entities") + "\n" + section(text, "ABEs")).matchAll(/\]\(([^)#\s]+)/g)) {
      const name = byFile.get(path.resolve(path.dirname(overview), m[1]).toLowerCase());
      if (name && !entities.includes(name)) entities.push(name);
    }
    const abes: AbeInfo[] = owned.map((m) => ({ id: m.folder!, primary: m.entity, entities: [...(m.entity ? [m.entity] : []), ...m.parts], dataModel: page(path.join(diagrams, `erd-${m.folder}.md`)) }));
    const dataModel = capabilityModel ?? page(path.join(diagrams, "erd.md"));
    const ucDir = path.join(capDir, "use-cases");
    const useCases = fs.existsSync(ucDir) ? fs.readdirSync(ucDir).filter((f) => f.endsWith(".md")).map((f) => {
      const uc = fs.readFileSync(path.join(ucDir, f), "utf8").replace(/\r\n/g, "\n");
      return uc.match(/^---\n[\s\S]*?^title:\s*(.+)$[\s\S]*?\n---/m)?.[1].trim().replace(/^["']|["']$/g, "") || uc.match(/^# (.+)$/m)?.[1].trim() || path.basename(f, ".md");
    }).sort(byName) : [];
    result.push({ id: capability, title, description: purpose.replace(/\s*\n\s*/g, " "), entities, mainEntities, abes, dataModel, useCases });
  }
  return result.sort((a, b) => a.title.localeCompare(b.title));
}
