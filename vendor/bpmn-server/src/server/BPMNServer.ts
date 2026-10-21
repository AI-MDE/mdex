import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __dirname = dirname(fileURLToPath(import.meta.url));
import { Logger } from '../common/Logger.js';
import { IConfiguration, ILogger, IAppDelegate, IBPMNServer, IDataStore, ICacheManager, IScriptHandler, IModelsDatastore } from '../index.js';
import { Engine } from './Engine.js';
import { Cron } from './Cron.js';
import { Listener } from './Listener.js';
import type { ILifecycleListener } from '../interfaces/lifecycle.js';

/**
 *	The main class of Server Layer
 *	provides the full functionalities:
 *	
 *		at start of the app:
 *			new BPMNServer(configuration,options);
 *			
 *		after that point:
 *		
 *			BPMNServer.engine.start(...)
 *			BPMNServer.engine.invoke(...)
 *			BPMNServer.dataStore.findInstances(...)
 *			BPMNServer.dataStore.findItems(...)
 */

/** Process-wide error handling belongs to the host. */

class BPMNServer implements IBPMNServer {
    /** Legacy static access retained for existing consumers; new integrations use instances. */
    private static legacyInstance: BPMNServer | undefined;


	engine: Engine;
	listener: Listener;
	configuration: IConfiguration;
	logger: ILogger;
	definitions;
	appDelegate: IAppDelegate;
	dataStore: IDataStore;
	cache: ICacheManager;
	scriptHandler: IScriptHandler;
	cron: Cron;
	error;


	/**
	 * Server Constructor
	 * 
	 * @param configuration	see 
	 * @param logger
	 */

	constructor(configuration: IConfiguration, logger?: ILogger, options = {}) {

		if (logger == null) {
			logger = new Logger({});
		}
		this.listener = new Listener();
		this.logger = logger;
		this.configuration = configuration;
		this.cron = new Cron(this);
		this.engine = new Engine(this);

		this.cache = configuration.cacheManager(this);
		this.dataStore = configuration.dataStore(this);
		this.definitions = configuration.definitions(this);
		this.appDelegate = configuration.appDelegate(this);
		this.scriptHandler = configuration.scriptHandler(this);
	
		//this.acl = new ACL(this);
		//this.iam = new IAM(this);
		this.logger.log('bpmn-server version ' + BPMNServer.getVersion());

		BPMNServer.legacyInstance = this;
		this.appDelegate.startUp(options);

		if (options['cron'] == false) {
			return;
		}
		else {
			void this.cron.start().catch(error => this.logger.error(error));
		}
	}
	/** Subscribe without coupling the engine to application implementations. */
	onLifecycle(listener: ILifecycleListener): () => void {
		return this.listener.subscribe(listener);
	}
	/** Release server-owned timers and cached executions. */
	async shutdown(): Promise<void> {
		this.cron.stop();
		await this.cache.shutdown();
		this.listener.removeAllListeners();
		this.listener.clearSubscriptions();
		if (BPMNServer.legacyInstance === this) BPMNServer.legacyInstance = undefined;
	}
	status() {
		return {
			version: BPMNServer.getVersion(),
			cache: this.cache.list(),
			engineRunning: this.engine.runningCounter,
			engineCalls: this.engine.callsCounter,
			memoryUsage: process.memoryUsage(),
		};
	}
	/** @deprecated Prefer the instance returned by the constructor. */
	static getInstance(): BPMNServer {
		if (!BPMNServer.legacyInstance) throw new Error('BPMN Server not initialized');
		return BPMNServer.legacyInstance;
	}
	/** @deprecated Prefer server.engine. */
	static get engine(): Engine { return BPMNServer.getInstance().engine; }
	static getVersion() {
		if (typeof __dirname === 'undefined') return 'unknown';
		const configPath = __dirname+'/../../package.json';
		const fs = require('fs');

		if (fs.existsSync(configPath)) {

			var configuration = JSON.parse(fs.readFileSync(configPath, 'utf8'));
			var _version = configuration['version'];
			return _version;
		}
		else
			return 'cannot locate package.json current: ' + __dirname+' path '+configPath;
    }
}

export { BPMNServer };
