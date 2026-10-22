# Standalone BPMN Server compatibility test bed

BPMN Server as an application that is not an MDE one uses it: **no MDE dependency**. It imports the vendored engine directly and uses its public API as it always was: `new BPMNServer(configuration, logger, options)`, the `Configuration` with its factories, an application delegate whose methods are the service tasks, the file-based definitions folder, `BPMNServer.engine`.

| Test | What |
|---|---|
| `tests/legacy.test.mjs` | the legacy static access and independent instances together |
| `tests/workflow.test.mjs` | the property claim (`processes/property-claim.bpmn`): started, its user task completed, the server restarted while the claim waits for its payment message, the message ending it on the new server; on MongoDB (the engine's default storage) with `BPMN_TEST_MONGO_URL`, else on the in-memory storage adapter |

## Run

```sh
npm run build:bpmn                     # at the repository's root: the engine builds before it runs
cd apps/bpmn-standalone && npm test    # BPMN_TEST_MONGO_URL=mongodb://127.0.0.1:27017 for MongoDB
```
