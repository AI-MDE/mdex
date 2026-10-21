// HR-Prototype's own code for the MDE runtime (method/metamodel/design/entity-class.md). The runtime
// runs the application from its design; this module gives it what the design cannot say, and the
// runtime loads it with the model. Each Entity Class is a class on the runtime's EntityClass (or, for
// a concept the work-items Feature contributes, on the runtime's class for it), in its own file
// beside this one: the methods of the design's `code` rules, and hooks where a change sets a value
// of its own.
import { ProjectAssignment } from "./ProjectAssignment.ts";
import { ClientContact } from "./ClientContact.ts";
import { WorkItem, Assignment } from "./WorkItems.ts";

import type { IncomingMessage, ServerResponse } from "node:http";
import pg from "pg";
import { Application } from "@ai-mde/runtime";
import { AssignmentRequestRoutes } from "./AssignmentRequestRoutes.ts";

// Also read by what loads the model without starting the application (the Workbench's design views,
// the scenario runner).
export const entityClasses = { ProjectAssignment, ClientContact, WorkItem, Assignment };

/**
 * HR-Prototype on the runtime: its Entity Classes, and, on the runtime's one port beside its API and
 * its pages, the assignment approval service's routes (AssignmentRequestRoutes), on PostgreSQL.
 */
export class HRPrototype extends Application {
  entityClasses = entityClasses;
  #pool: pg.Pool | null = null;
  #approvals: AssignmentRequestRoutes | null = null;

  async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    return this.#routes().handle(req, res);
  }

  async onStop(): Promise<void> {
    await this.#pool?.end();
  }

  /** The approval routes, made on first use: with a pool when the records are in PostgreSQL. */
  #routes(): AssignmentRequestRoutes {
    if (this.#approvals) return this.#approvals;
    const c = this.config;
    if (c.persistence === "postgres") {
      this.#pool = new pg.Pool({
        host: c.get("DB_HOST"), port: c.number("DB_PORT", 5432), database: c.get("DB_NAME"),
        user: c.get("DB_USER"), password: c.get("DB_PASSWORD"), connectionTimeoutMillis: 500,
      });
    }
    return this.#approvals = new AssignmentRequestRoutes(c.get("BASE_PATH") || "/", this.#pool);
  }
}

if (import.meta.main) Application.main(HRPrototype);
