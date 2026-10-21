
import { Logger } from '../common/Logger.js';

import { ServerComponent } from './ServerComponent.js';

import { IEventData, ICron } from '../index.js';

import * as duration from 'iso8601-duration';
import { CronExpressionParser } from 'cron-parser';
const parse = duration.parse;
const end = duration.end;
const toSeconds = duration.toSeconds;

class Cron  extends ServerComponent implements ICron {

	private timersStarted = false;
	private checkingTimers = false;
    private readonly scheduledItems = new Map<string, ReturnType<typeof setTimeout>>();
    private readonly scheduledProcesses = new Map<string, ReturnType<typeof setTimeout>>();
    private stopped = false;
    stop(): void {
        this.stopped = true;
        this.timersStarted = false;
        for (const timer of this.scheduledItems.values()) clearTimeout(timer);
        for (const timer of this.scheduledProcesses.values()) clearTimeout(timer);
        this.scheduledItems.clear();
        this.scheduledProcesses.clear();
    }
	private static timersFired = 0;

	static timerScheduled(timeDue) {
		Cron.timersFired++;
    }
	static timerEnded(item) {
		Cron.timersFired--;

    }
	async checkTimers(duration = 0) {
		return;
	}
	async start() {
		this.startTimers();
    }
	async startTimers() {
        this.stopped = false;

		if (this.timersStarted)
			return;
		this.timersStarted = true;

		try {
			await this.definitions.rebuild();
		}
		catch(exc)
		{
			console.log(exc);
		}

//		this.logger.log("Start timers");

		let promises = [];
		const self = this;
		try {

			let precision = this.configuration.timers.precision;
			if (!precision)
				precision = 3000;
			let target = new Date().getTime();
			let query, list, i;
			target += precision;

			query = { "events.subType": "Timer" };
			list = await self.definitions.findEvents(query);

			for (i = 0; i < list.length; i++) {
				let entry = list[i];
				if (entry.timeDue) {
					this.scheduleProcess(entry)
				}
			}

			// { "items.timeDue": { $lt: new ISODate("2020-06-14T19:44:38.541Z") } }	
			// query = { "items.timeDue": { $lt: target } };
			query = { "items.timeDue": { $exists: true }, "items.status": "wait" };
			
			//query = { query: { "items.timeDue": { $lt: new Date(target).toISOString() } } };
			//query = { items: {timeDue: { $lt: new Date(target).toISOString() } }};
			list = await this.dataStore.findItems(query);
//			this.logger.log("...items query returend " + list.length);
			for (i = 0; i < list.length; i++) {
				let item = list[i];
				if (item.timeDue) {
					let now = new Date();
					self.logger.log(`...checking timer: ${item.timeDue}`);

					this.scheduleItem(item);
				}
			}
		}
		catch (exc) {
			console.log(exc);
		}
		await Promise.all(promises);

		//this.logger.log("... all timers are done.");
	}

	private async itemTimerExpired(entry: any) {
        await this.engine.invoke({ 'items.id': entry.id }, null);
    }
	private async processTimerExpired(event: any) {
        await this.definitions.updateTimer(event.modelName);
        event.referenceDateTime = new Date().getTime();
        this.scheduleProcess(event);
        await this.engine.start(event.modelName, null, null, event.elementId);
    }
	private scheduleProcess( entry) {
		const delay = Cron.timeDue(entry.expression,entry.referenceDateTime);
		if (delay !== null && Number.isFinite(delay)) {
            const key = String(entry.modelName) + ':' + String(entry.elementId);
            if (this.scheduledProcesses.has(key) || this.stopped) return;
            

			const scheduleAt = new Date(delay * 1000 + new Date().getTime());
			console.log("scheduling process " + entry.modelName + " delayed by " + delay + " seconds, scheduled at: " + scheduleAt );
			if (delay < 0)
				this.scheduledProcesses.set(key, setTimeout(() => { this.scheduledProcesses.delete(key); if (!this.stopped) void this.processTimerExpired(entry).catch(error => this.logger.error(error)); }, 100));
			else 
				this.scheduledProcesses.set(key, setTimeout(() => { this.scheduledProcesses.delete(key); if (!this.stopped) void this.processTimerExpired(entry).catch(error => this.logger.error(error)); }, delay * 1000));

        }
	}
	private scheduleItem(entry) {

		const now = new Date().getTime();
		let delay;
		delay = entry.timeDue - now;
		if (delay < 0) delay = .1;
		const key = String(entry.id);
        if (this.scheduledItems.has(key) || this.stopped) return;
        
        this.scheduledItems.set(key, setTimeout(() => { this.scheduledItems.delete(key); if (!this.stopped) void this.itemTimerExpired(entry).catch(error => this.logger.error(error)); }, delay));
	}

	static checkCron(expression,referenceDateTime) {


		const now = new Date().getTime();

		try {
			var options = {
				currentDate: referenceDateTime
			};

			const interval = CronExpressionParser.parse(expression, options);
			const next = interval.next();
			const delay = (next.getTime()- now)/1000;
			return delay;
		} catch (err) {
			return null;
		} 

    }
	static timeDue(expression,referenceDateTime) {
		if (expression) {
			let baseDate = new Date();
			let delay;
			const now = new Date().getTime();
			if (referenceDateTime) {
				baseDate = new Date(referenceDateTime);
			}
			try {
				delay = Cron.checkCron(expression, baseDate);
				if (delay) {
					console.log(" expression " + expression + " base date" + baseDate+ " -> delay of " + delay + " sec " + delay / 60 + " min" + delay/3600 + " hours ");
				}
				else {
					delay = toSeconds(parse(expression));
					if (referenceDateTime) {
						delay += (referenceDateTime - now) / 1000;
					} 
//					console.log(" expression " + expression + " base date" + baseDate + " -> delay of " + delay + " sec " + delay / 60 + " min" + delay / 3600 + " hours ");
				}
			}
			catch (exc) {
				console.log(exc,'expression',expression);
				return null;
            }

			return delay;
		}
		return null;
    }
	/**
	 * Schedule Scripts
	 *	script,itemId(scope),dateTime,cancelCondition
	 *	1.	ScheduleScripts is called by app
	 *	2.	Save in DB in case of system failure or shutdown
	 *	3.	if due within period issue setTime
	 *	4.	checkForDueScripts: Check periodically for prev. old scripts and scripts due in next prev.
	 *			Prev. scripts fire now
	 *					executeScript
	 *			due issue setTimeout for them
	 *					setTimerForScript
	 *	
	 * 
	 **/
}

class ScriptScheduler {
	script;
	itemId;
	dateDue;
	cancelCondition;
	constructor(script, item, dateDue, cancelCondition) {
		this.script = script;
		this.itemId = item.id;
		if (dateDue) {// within period
			this.executeScript(item);
		}
	}
	executeScript(item = null) {
		if (item) { // no need to retrieve just fire it

		}
	}
	save() {

    }

	static checkForDueScripts() {

    }

}
export { Cron};
