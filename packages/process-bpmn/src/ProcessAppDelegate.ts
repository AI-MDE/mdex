// The engine's application delegate in an MDE application: service tasks are the application's
// operations (ServiceTasks); a service task that names none is refused, rather than skipped.
import { DefaultAppDelegate } from "@ai-mde/bpmn-server";
import type { ServiceTasks } from "./ServiceTasks.ts";

export class ProcessAppDelegate extends DefaultAppDelegate {
  readonly #services: ServiceTasks;

  constructor(server: unknown, services: ServiceTasks) {
    super(server);
    this.#services = services;
  }

  async getServicesProvider(): Promise<any> { return this.#services.provider(); }

  startUp(): void { }

  async serviceCalled(_input: unknown, _context: unknown, item: any): Promise<never> {
    throw new Error(`The service task ${item?.elementId ?? ""} names no application operation: give it implementation="<Entity>.<operation>"`);
  }
}
