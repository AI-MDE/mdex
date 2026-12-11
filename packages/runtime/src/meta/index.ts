// Runtime import boundary: the meta component. It reads and loads the application's model:
// `loadApplication(specsDir)` from the design (src/meta/model.ts), or, for an application not yet
// designed, from its requirements (src/meta/requirements/). Where the model is kept and how it is
// put together are its to know. It depends on nothing in the engine, the store, or the HTTP layer.
export { loadApplication, entityClassFolder, appModuleFile } from "./load.ts";
export type { LoadedApplication } from "./load.ts";
export { loadModel, hasModel, modelFolder } from "./model.ts";
export { ModelError, OnModelError } from "./ModelError.ts";
export type { ApplicationModel } from "./ApplicationModel.ts";
export type { RuleDefinition } from "./RuleDefinition.ts";
export type { RoleDefinition } from "./RoleDefinition.ts";
export type { PageDesign } from "./PageDesign.ts";
export type { Realization } from "./Realization.ts";
export { applyAuthorizationFile } from "./authorization-file.ts";
export { RULE_CONDITIONS, conditionHolds, whenHolds } from "./conditions.ts";
export { deriveRelationships } from "./relationships.ts";
export { PageCatalog } from "./PageCatalog.ts";
export { UiDefinition, UI_SCHEMA_ID, PAGE_SCHEMA_ID } from "./UiDefinition.ts";
export { UiFiles } from "./UiFiles.ts";
export type { PageFile } from "./UiFiles.ts";
export { RuntimeSchemas, RuntimeSchema } from "./RuntimeSchemas.ts";
export { OpenApiDocument } from "./OpenApiDocument.ts";
export { WorkflowDefinitions } from "./WorkflowDefinitions.ts";
export type { ProcessDefinition } from "./WorkflowDefinitions.ts";
export type { CatalogEntry, CatalogServe, CatalogLink } from "./PageCatalog.ts";
// The application's other knowledge: architecture, roles' specs, the optional Feature catalog.
export { loadArchitecture, loadRoles, validateArchitecture, loadFeatureCatalog, featuresFor } from "./knowledge.ts";
// The requirement readers: for an application not yet designed, and the Workbench's capability pages.
export { loadEntities, entityNamesIn } from "./requirements/entity.ts";
export { loadUseCases } from "./requirements/use-case.ts";
export { loadCapabilities, entityFolders, abeFolders, CAPABILITY_RESERVED_FOLDERS } from "./requirements/capability.ts";
export { specFolders, loadEntitiesFrom, loadUseCasesFrom } from "./requirements/application.ts";
