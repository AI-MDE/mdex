import type { ProcessEngine, ProcessStart, ProcessCaller, ProcessInstance, ProcessMessage, ProcessSignal, ProcessDefinition } from '../ProcessEngine.js';

export interface BPMNDriver extends ProcessEngine {}

/** BPMN implementation is injected; MDEX does not import engine internals. */
export class BPMNEngineAdapter implements ProcessEngine {
  constructor(private readonly driver: BPMNDriver) {}
  start(request: ProcessStart, caller: ProcessCaller): Promise<ProcessInstance> { return this.driver.start(request, caller); }
  get(id: string, caller: ProcessCaller): Promise<ProcessInstance | undefined> { return this.driver.get(id, caller); }
  cancel(id: string, caller: ProcessCaller): Promise<void> { return this.driver.cancel(id, caller); }
  message(request: ProcessMessage, caller: ProcessCaller): Promise<string[]> { return this.driver.message(request, caller); }
  signal(request: ProcessSignal, caller: ProcessCaller): Promise<void> { return this.driver.signal(request, caller); }
  deploy(definition: ProcessDefinition, caller: ProcessCaller): Promise<void> { return this.driver.deploy(definition, caller); }
}
