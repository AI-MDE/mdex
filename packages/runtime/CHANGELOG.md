# Changelog: @ai-mde/runtime

Earlier versions are described in docs/runtime-application-architecture.md (§25, the status).

## 0.10.0 — 2026-10-21

- Process mode: the `ProcessEngine` port gains `completeTask`; the `process` event consumer (`do: { process }`: `{ start }`, `{ message, correlate }`, `{}` on a work item's completion), built in, to whatever `Component.ProcessEngine` the application provides (@ai-mde/process-bpmn).
- The process engine is stopped before the API closes, since it calls it.
- Removed: the pass-through `BPMNEngineAdapter` and the BPMN-specific `process/interfaces` (the engine's own ports replace them).
