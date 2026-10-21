# BPMN Server refactor in MDEX

Work on the feature/process-engine-integration branch. Bring the upstream source into this repository before modifying it. Keep upstream history and MIT attribution.

Refactor goals: remove process-wide uncaughtException handler; eliminate reliance on static BPMNServer.instance; inject server components; isolate data stores and application API; use lifecycle listeners for internal notifications; keep logging independent; preserve instance locking and timer semantics; avoid imports from MDEX into BPMN Server.

Application owns authentication, authorization, user assignments and business operations. Engine emits lifecycle notifications, not application business events.

Do not open an upstream pull request until integration tests pass and changes have been reviewed.
