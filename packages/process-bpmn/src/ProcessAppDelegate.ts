// The engine's application delegate in an MDE application:
//
// - service tasks are the application's operations (ServiceTasks); a service task that names none is
//   refused, rather than skipped;
// - a throw event (a message or signal thrown) is decided here, since the engine asks the delegate for
//   every one: named after a business event the application declares as reported, it is for the
//   application (its item is marked, and the task sync reports it after the instance is saved, once);
//   named otherwise, it is the engine's own, delivered to the processes that catch it.
import { DefaultAppDelegate } from "@ai-mde/bpmn-server";
import type { ServiceTasks } from "./ServiceTasks.ts";
import type { ApplicationEvents } from "./ApplicationEvents.ts";
import { ProcessRecord } from "./ProcessRecord.ts";

/** Where a throw bound for the application is marked, on its item (saved with it). */
export const OUTBOUND = "outbound";

export class ProcessAppDelegate extends DefaultAppDelegate {
  readonly #services: ServiceTasks;
  readonly #events: ApplicationEvents;

  constructor(server: unknown, services: ServiceTasks, events: ApplicationEvents) {
    super(server);
    this.#services = services;
    this.#events = events;
  }

  async getServicesProvider(): Promise<any> { return this.#services.provider(); }

  startUp(): void { }

  async serviceCalled(_input: unknown, _context: unknown, item: any): Promise<never> {
    throw new Error(`The service task ${item?.elementId ?? ""} names no application operation: give it implementation="<Entity>.<operation>"`);
  }

  async messageThrown(messageId: string, data: unknown, matchingKey: unknown, item: any) {
    if (await this.#toApplication(messageId, data, item)) return;
    return super.messageThrown(messageId, data, matchingKey, item);
  }

  async signalThrown(signalId: string, data: unknown, matchingKey: unknown, item: any) {
    if (await this.#toApplication(signalId, data, item)) return;
    return super.signalThrown(signalId, data, matchingKey, item);
  }

  /** Marks the throw for the application when its name is a reported business event; true when it did. */
  async #toApplication(name: string, data: unknown, item: any): Promise<boolean> {
    const event = await this.#events.of(name);
    if (!event) return false;
    const given = data && typeof data === "object" ? data as Record<string, unknown> : {};
    const source = Object.keys(given).length ? given : ProcessRecord.businessData(item?.token?.execution?.instance?.data);
    const facts = Object.fromEntries(event.facts.filter((f) => f in source).map((f) => [f, source[f]]));
    item.statusDetails = { ...(item.statusDetails ?? {}), [OUTBOUND]: { type: event.id, version: event.version, subject: event.subject, data: facts } };
    return true;
  }
}
