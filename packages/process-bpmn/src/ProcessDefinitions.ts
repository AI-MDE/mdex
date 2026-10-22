// Deployed process definitions, by key and version (docs/Process_Management_Architecture.md §5): a
// deployed revision never changes; the latest starts new instances; a running instance keeps the
// definition it started with (the engine saves its source with it). Each revision is an engine model
// named `<key>@<version>`; only the latest one's start events (messages, signals, timers) are
// listened for, so a new revision does not leave the old one starting instances.
import { createHash } from "node:crypto";
import { conflictError, notFoundError, invalidError } from "./ProcessErrors.ts";

const VERSIONS = "mde_process_versions";
const MODELS = "wf_models";

type Revision = { version: string; checksum: string; deployedAt: string; deployedBy: string };
type VersionsDoc = { id: string; latest: string; versions: Revision[] };

export class ProcessDefinitions {
  readonly #server: any;

  constructor(server: any) { this.#server = server; }

  get #store() { return this.#server.documentStore ?? this.#server.dataStore.db; }
  get #database(): string { return this.#server.dataStore.dbConfiguration?.db ?? "bpmn"; }

  static modelName(processKey: string, version: string) { return `${processKey}@${version}`; }

  /** Deploys a revision: the same key and version again with the same XML is a repeat; with other XML, refused. */
  async deploy(processKey: string, version: string, bpmnXml: string, deployedBy: string): Promise<{ deployed: boolean }> {
    for (const [name, value] of [["processKey", processKey], ["version", version]]) {
      if (typeof value !== "string" || !/^[A-Za-z0-9][\w.-]*$/.test(value)) throw invalidError(`${name} must be letters, digits, '.', '-' or '_': ${value}`);
    }
    const checksum = createHash("sha256").update(bpmnXml).digest("hex");
    const locker = this.#server.locker;
    await locker.lock("deploy:" + processKey);
    try {
      const doc = await this.#versions(processKey);
      const existing = doc?.versions.find((r) => r.version === version);
      if (existing) {
        if (existing.checksum !== checksum) throw conflictError(`${processKey} version ${version} is deployed with other content: a deployed revision does not change; deploy a new version`);
        return { deployed: false };
      }
      // The engine parses it first: a definition that does not load is refused before anything is stored.
      await this.#server.definitions.save(ProcessDefinitions.modelName(processKey, version), bpmnXml, null);
      if (doc?.latest) await this.#store.update(this.#database, MODELS, { name: ProcessDefinitions.modelName(processKey, doc.latest) }, { $set: { events: [] } });
      const revision: Revision = { version, checksum, deployedAt: new Date().toISOString(), deployedBy };
      await this.#store.update(this.#database, VERSIONS, { id: processKey }, { $set: { id: processKey, latest: version, versions: [...(doc?.versions ?? []), revision] } }, { upsert: true });
      return { deployed: true };
    }
    finally {
      await locker.release("deploy:" + processKey);
    }
  }

  /** The engine model to start: the version asked for, else the latest. */
  async resolve(processKey: string, version?: string): Promise<{ model: string; version: string; title: string }> {
    const doc = await this.#versions(processKey);
    if (!doc) throw notFoundError(`No process ${processKey} is deployed`);
    const chosen = version ?? doc.latest;
    if (!doc.versions.some((r) => r.version === chosen)) throw notFoundError(`${processKey} has no deployed version ${chosen}`);
    const model = ProcessDefinitions.modelName(processKey, chosen);
    const [record] = await this.#store.find(this.#database, MODELS, { name: model }, { processes: 1 });
    return { model, version: chosen, title: record?.processes?.[0]?.name ?? processKey };
  }

  /** Every deployed process: its key, its latest version, and its versions (oldest first). */
  async list(): Promise<{ processKey: string; latest: string; versions: { version: string; deployedAt: string }[] }[]> {
    const docs = await this.#store.find(this.#database, VERSIONS, {}, null);
    return docs.map((d: VersionsDoc) => ({ processKey: d.id, latest: d.latest, versions: d.versions.map((r) => ({ version: r.version, deployedAt: r.deployedAt })) }));
  }

  /** The deployed revisions of a key, oldest first. */
  async versions(processKey: string): Promise<Revision[]> {
    return (await this.#versions(processKey))?.versions ?? [];
  }

  async #versions(processKey: string): Promise<VersionsDoc | null> {
    const [doc] = await this.#store.find(this.#database, VERSIONS, { id: processKey }, null);
    return doc ?? null;
  }
}
