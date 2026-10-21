import test from 'node:test';
import assert from 'node:assert/strict';
import { BPMNServer } from '../../../vendor/bpmn-server/dist/server/BPMNServer.js';

test('standalone legacy and instance access work together', () => {
  const createConfig = () => ({
    timers: { precision: 3000 },
    cacheManager: () => ({ list: () => [], add() {}, getInstance() {}, shutdown() {} }),
    dataStore: () => ({ locker: { lock: async () => {}, release: async () => {} } }),
    definitions: () => ({ rebuild: async () => {} }),
    appDelegate: () => ({ startUp() {} }),
    scriptHandler: () => ({})
  });
  const first = new BPMNServer(createConfig(), undefined, { cron: false });
  const second = new BPMNServer(createConfig(), undefined, { cron: false });
  assert.notEqual(first.engine, second.engine);
  assert.equal(BPMNServer.getInstance(), second);
  assert.equal(BPMNServer.engine, second.engine);
  assert.equal(first.engine.server, first);
});
