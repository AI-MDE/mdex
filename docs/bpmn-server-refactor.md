# BPMN Server refactor in MDEX

The BPMN Server source is vendored in [vendor/bpmn-server](../vendor/bpmn-server), from `bpmnServer/bpmn-server` (its source commit, licence and every change intended upstream: [UPSTREAM.md](../vendor/bpmn-server/UPSTREAM.md)), and refactored there to be embedded: by an MDE application through [@ai-mde/process-bpmn](../packages/process-bpmn/README.md), or by any other application through its public API, as before.

The application owns authentication, authorization, work items and assignments, and business operations; the engine owns process definitions and their execution. The engine emits lifecycle notifications, not the application's business events, and imports nothing of MDEX.

What was done, and what is not: [the completion handoff](../vendor/bpmn-server/bpmn-server-architecture-completion.md). No upstream pull request is open; one is prepared per change in UPSTREAM.md once the branch is reviewed.
