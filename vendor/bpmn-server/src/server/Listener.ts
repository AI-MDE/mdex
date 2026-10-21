import { EventEmitter } from "events";
import { IExecution } from "../interfaces/index.js";
import type { ILifecycleListener } from "../interfaces/lifecycle.js";

class Listener extends EventEmitter {
    private readonly lifecycleListeners = new Set<ILifecycleListener>();

    clearSubscriptions(): void { this.lifecycleListeners.clear(); }

    subscribe(listener: ILifecycleListener): () => void {
        this.lifecycleListeners.add(listener);
        return () => { this.lifecycleListeners.delete(listener); };
    }


    async doEvent(event,execution,item=null ,eventDetails={}) {
        execution.item = item;
        await this.delegateEvent(event, execution,eventDetails);        
        await this.emitAsync(event, { event, context: execution, eventDetails });
        await this.emitAsync('all', { event, context: execution, eventDetails });
        for (const listener of [...this.lifecycleListeners]) {
            await listener.onEvent({ type: event, context: execution, details: eventDetails });
        }
    }
    /** Node EventEmitter.emit is synchronous and does not await async listeners. */
    private async emitAsync(name: string, payload: unknown): Promise<void> {
        for (const listener of this.listeners(name)) {
            await (listener as (value: unknown) => unknown)(payload);
        }
    }
    async delegateEvent(event, execution: IExecution,eventDetails) {

        const app= execution.appDelegate;
        const defDelegate = null;//execution.defDelegate;

        if (app[event]) {
            // method exists in the component
            await app[event](event,execution,eventDetails); // call it
        }
        if (defDelegate && defDelegate[event]) {
            // method exists in the component
            await defDelegate[event](event, execution,eventDetails); // call it
        }

       
    }


}

export {Listener}