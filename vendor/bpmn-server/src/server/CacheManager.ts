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
	/** Clear only this server's cached executions. */
	async shutdown() {
		this.logger.log('Shutdown execution cache');
		this.liveInstances.clear();
	}

}
export { CacheManager , NoCacheManager};
