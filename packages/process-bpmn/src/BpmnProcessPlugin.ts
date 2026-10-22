// The adapter as the runtime installs it: an adapter plugin for Component.ProcessEngine. In the
// application's configure(c):
//
//   c.registerPlugin(BpmnProcessPlugin.create(async (c) => ({ api: …, store: … })));
//
// The engine is made on first use (the process consumer's first delivery, or the application's own
// `await app.get(Component.ProcessEngine)`), and closed when the application stops.
import { Component } from "@ai-mde/runtime";
import type { AdapterPlugin, Container } from "@ai-mde/runtime";
import { BpmnProcessEngine } from "./BpmnProcessEngine.ts";
import type { BpmnProcessEngineOptions } from "./BpmnProcessEngine.ts";

export class BpmnProcessPlugin {
  static readonly id = "bpmn-server";

  static create(options: (c: Container) => BpmnProcessEngineOptions | Promise<BpmnProcessEngineOptions>): AdapterPlugin<BpmnProcessEngine> {
    return { id: BpmnProcessPlugin.id, capability: Component.ProcessEngine, apiVersion: 1, create: async (c) => BpmnProcessEngine.create(await options(c)) };
  }
}
