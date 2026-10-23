# Insurance process test bed

An MDE application whose property claims are handled by a BPMN process on its work items: the test bed of process mode ([process management](../../docs/Process_Management_Architecture.md), [@ai-mde/process-bpmn](../../packages/process-bpmn/README.md)), beside HR-Prototypex.

**Handle Property Claim** (`app/processes/property-claim.bpmn`): a clerk submits a claim; its process starts (the design's subscription `claim-handling-starts`); it verifies coverage by calling `Claim.verifyCoverage` through the API, as the engine's own user; a covered claim is assessed by an assessor, as a work item in their work (a Candidate assignment to the `assessor` role); completing it advances the process (`process-task-completes`); the clerk's confirmation of the payment ends it (`payment-confirms-claim`), and its work item is completed. An uncovered claim is rejected at once.

| | |
|---|---|
| Design | `specs/design/capabilities/claims/design.json` (Claim, and the work-items Feature's concepts), `specs/design/authorization.json` (clerk, assessor, reviewer, processEngine, admin) |
| Processes | `MDE_PROCESSES=bpmn`: the runtime installs the engine and deploys the design's processes; the engine acts with the role `processEngine` |
| Code | `app/backend/Claim.ts` (`verifyCoverage`); `app/backend/app.ts` only names it |
| The process | `specs/design/capabilities/claims/processes/property-claim.bpmn`, named in `design.json`'s `processes` (version 2), deployed by the runtime from the design |
| Data | `app/data/seed.json`: two claims (one over the covered amount), the work item and assignment types (`ClaimHandling` binds the process), the users (a clerk, an assessor, a reviewer, an administrator) |
| The engine's state | `app/data/process-engine.json`, beside the data; PostgreSQL when `PROCESS_DATABASE_URL` is set |

The design is the test bed's own, written in the compiled form; the Method's process mode, which would compile it from requirements, is not there yet.

## Run

From the repository's root, after `npm ci` and `npm run build:bpmn`:

```sh
cd apps/insurance
cp .env.example .env
npm start            # the API on MDE_RUNTIME_PORT (3094)
npm test             # end to end over HTTP; BPMN_TEST_PG_URL=postgres://… for the engine on PostgreSQL
```
