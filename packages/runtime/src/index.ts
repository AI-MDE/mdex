// The runtime package's root: what an application's own code imports (app/backend/*.ts), such as
// `import { EntityClass } from "@ai-mde/runtime"`. The components are under their own paths
// (@ai-mde/runtime/meta, /engine, /store, /api, /server, /app, /testing). An application extends
// Application (its app/backend/app.ts) and EntityClass (one per entity that needs one).
export { EntityClass, LifecyclePoint, LifecycleHandlers, Context, Transaction, TransactionOperation, Query, Feature, RuntimeError, SYSTEM } from "./engine/index.ts";
export type { Principal, Caller, TransactionData, TransactionOperationData } from "./engine/index.ts";
export { Application, Component, Container, Config } from "./app/index.ts";
export { GrantAuthorizer, SELF } from "./engine/GrantAuthorizer.ts";
export type { Authorizer, Decision, Restriction } from "./engine/Authorizer.ts";
export type { TransactionObserver } from "./engine/TransactionObserver.ts";
export type { BusinessEventSink } from "./engine/BusinessEventSink.ts";
export { BusinessEvents, DeliveryStatus } from "./events/index.ts";
export type { Occurrence, SubscriptionDefinition, Consumer } from "./events/index.ts";
export { EventRaiser } from "./entity/EventRaiser.ts";
export { WorkItemClass, WorkItemTypeClass, AssignmentClass, AssignmentTypeClass, LinkClass, CommentClass, Target, TargetKind, WorkItemStatus } from "./work/index.ts";
export type { AdapterPlugin } from "./app/Container.ts";
export { DefaultEntityClassFactory } from "./entity/EntityClassFactory.ts";
export type { EntityClassFactory } from "./entity/EntityClassFactory.ts";
export type { ProcessEngine, ProcessInstance, ProcessStart, ProcessCaller, ProcessMessage, ProcessSignal, ProcessDefinition, BusinessReference, ProcessTaskCompletion, ProcessTaskCompleted, ProcessStatusValue } from "./process/ProcessEngine.ts";
export { ProcessStatus } from "./process/ProcessEngine.ts";
export type { ProcessDefinitionSummary } from "./process/ProcessEngine.ts";
export type { ProcessHost, ProcessAdapterModule } from "./process/ProcessHost.ts";
export { ProcessDeployer } from "./process/ProcessDeployer.ts";
export { ProcessConsumer } from "./process/ProcessConsumer.ts";
