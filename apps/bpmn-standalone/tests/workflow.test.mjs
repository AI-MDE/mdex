// The engine as a non-MDEX application uses it: its own configuration, its own application delegate
// (the service tasks as its methods), the legacy constructor and static access, the file-based
// definitions folder. A claim is started, its user task completed, the server restarted while the
// claim waits for its payment message, and the message ends it on the new server.
//
// On MongoDB (the engine's default storage) when BPMN_TEST_MONGO_URL is set; on the in-memory storage
// adapter (one setting, `documentStore`) otherwise, kept across the restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  BPMNServer, Configuration, ModelsDatastore, DataStore, NoCacheManager, DefaultAppDelegate, ScriptHandler, Logger, MemoryDocumentStore,
} from '../../../vendor/bpmn-server/dist/index.js';

const MONGO = process.env.BPMN_TEST_MONGO_URL;
const DB = 'bpmn_standalone_' + randomUUID().slice(0, 8);
const memory = new MemoryDocumentStore();

/** The instances the service was called for. */
const verified = [];

/** The application's own delegate: its service is a method (called unbound, as the engine calls services). */
class ClaimsDelegate extends DefaultAppDelegate {
  startUp() { }
  async verifyCoverage(input, context) {
    verified.push(context.item.token.execution.id);
    context.item.token.appendData({ covered: true }, context.item);
  }
}

function serverOn(dir) {
  const logger = new Logger({ toConsole: false });
  const settings = {
    definitionsPath: dir,
    timers: { forceTimersDelay: 0, precision: 3000 },
    database: { MongoDB: { db_url: MONGO ?? 'unused://', db: DB } },
    logger,
    definitions: (server) => new ModelsDatastore(server),
    appDelegate: (server) => new ClaimsDelegate(server),
    dataStore: (server) => new DataStore(server),
    cacheManager: (server) => new NoCacheManager(server),
    scriptHandler: () => new ScriptHandler(),
    ...(MONGO ? {} : { documentStore: () => memory }),
  };
  return new BPMNServer(new Configuration(settings), logger, { cron: false });
}

test(`standalone: a claim through the legacy API, across a restart (${MONGO ? 'MongoDB' : 'in memory'})`, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpmn-standalone-')) + path.sep;
  fs.copyFileSync(fileURLToPath(new URL('../processes/property-claim.bpmn', import.meta.url)), dir + 'property-claim.bpmn');
  if (MONGO) t.after(async () => { const { MongoClient } = await import('mongodb'); const c = new MongoClient(MONGO); await c.connect(); await c.db(DB).dropDatabase(); await c.close(); });

  const first = serverOn(dir);
  await first.ready;
  await first.dataStore.install();
  await first.definitions.rebuild();
  assert.equal(BPMNServer.engine, first.engine, 'the static accessor answers the server');

  const started = await BPMNServer.engine.start('property-claim', { claimId: 'S-1' });
  const task = started.instance.items.find((i) => i.elementId === 'AssessClaim' && i.status === 'wait');
  assert.ok(task, 'the claim waits for its assessment');
  assert.deepEqual(verified, [started.id]);
  const assessed = await first.engine.invoke({ 'items.id': task.id }, { assessment: 'pay' }, 'assessor-1');
  assert.ok(assessed.instance.items.some((i) => i.elementId === 'PaymentConfirmed' && i.status === 'wait'));
  await first.shutdown();

  // A new server, as after a restart: the instance is where it was saved.
  const second = serverOn(dir);
  await second.ready;
  const waiting = await second.dataStore.findItems({ 'items.messageId': 'PaymentConfirmed', 'items.status': 'wait' });
  assert.deepEqual(waiting.map((i) => i.instanceId), [started.id]);
  const done = await second.engine.throwMessage('PaymentConfirmed', { paid: 1200 }, { id: started.id });
  assert.equal(done.instance.status, 'end');
  assert.equal(done.instance.data.assessment, 'pay');
  assert.equal(done.instance.data.paid, 1200);
  await second.shutdown();
});
