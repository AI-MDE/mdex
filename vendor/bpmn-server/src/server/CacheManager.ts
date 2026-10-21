import { ServerComponent} from './ServerComponent.js';
import { EXECUTION_EVENT, ICacheManager, IExecution } from '../interfaces/index.js';

class NoCacheManager extends ServerComponent implements ICacheManager {

	constructor(server)  {
		super(server);
    }

	list() {return  [];	}
	/**
	**/
	getInstance(instanceId) {	return null; }

	add(execution:IExecution) { return null; }
	remove(instanceId) {return null;	}
	//	shutsdown all instances that are still live
	shutdown() {	}
	restart() {		}
}

class CacheManager extends ServerComponent implements ICacheManager {
	private readonly liveInstances = new Map<string, IExecution>();

	constructor(server)  {
		super(server);

		var self = this;
		server.listener.on(EXECUTION_EVENT.process_end,
			function ({ context, event, }) {
//				console.log(`--->Cache Event: ${event} Removing Instance:`, context.instance.id);
				self.remove(context.instance.id);
			});

    }

	list() {
		const items = [];
		this.liveInstances.forEach(item => { items.push(item); });
		return items;

	}
	/**
	**/
	getInstance(instanceId) {

		const instance = this.liveInstances.get(instanceId);
		return instance;
	}

	add(execution:IExecution) {

		this.liveInstances.set(execution.id, execution);
	}
	remove(instanceId) {
		this.liveInstances.delete(instanceId);
	}
	//	shutsdown all instances that are still live
	async shutdown() {

		this.logger.log("Shutdown..");
		const instances = this.liveInstances;
		let i = 0;
		const list = [];
		instances.forEach(item => { list.push(item); });
		for (i = 0; i < list.length; i++) {

			const engine = list[i];
			//await engine.stop();
			this.logger.log("shutdown engine " + engine.execution.name + " status : " + engine.execution.state);
			instances.delete(list[i].execution.id);
		}
	}
}
export { CacheManager , NoCacheManager};
