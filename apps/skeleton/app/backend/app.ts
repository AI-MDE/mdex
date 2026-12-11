// The application on the MDE runtime: only what its design cannot say. The runtime runs the rest
// from specs/design/. Add an Entity Class (a subclass of EntityClass, in its own file) for an entity
// with a code rule, a custom operation or a hook, and name it in entityClasses.
//
//   npm start    (mdex-app start: in the background, until npm stop)
//   npm run dev  (this file, in the foreground)
import { Application } from "@omnibuilder/runtime";
import { NotebookPage } from "./NotebookPage.ts";

export class Skeleton extends Application {
  entityClasses = { NotebookPage };
}

if (import.meta.main) Application.main(Skeleton);
