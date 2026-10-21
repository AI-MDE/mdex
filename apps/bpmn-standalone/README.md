# Standalone BPMN Server compatibility test bed

This application intentionally has **no MDEX runtime dependency**. It imports the vendored BPMN Server package directly, using its existing constructor, configuration and application delegate conventions.

Run after building the vendored server:

```sh
cd vendor/bpmn-server && npm install && npm run build
cd ../../apps/bpmn-standalone && npm test
```

The test suite covers legacy static access and independent server instances. Full persistence and workflow scenarios require a configured datastore and fixture process.
