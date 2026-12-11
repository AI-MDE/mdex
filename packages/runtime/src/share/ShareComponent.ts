// The Share component's server half (mde specs/design/framework/share-component.md), assembled for one application:
// its settings, its notes, its messages and the team members to send to, over the application's store and users.
// The HTTP layer serves it (src/http/ShareRoutes.ts).
import path from "node:path";
import type { UserStore } from "@omnibuilder/auth";
import type { Store } from "../store/Store.ts";
import { ShareSettings } from "./ShareSettings.ts";
import { Annotations, type RecordReader } from "./Annotations.ts";
import { Messages } from "./Messages.ts";
import { People } from "./People.ts";
import { Screenshots } from "./Screenshots.ts";
import { AgentNotes } from "./AgentNotes.ts";

export class ShareComponent {
  readonly settings: ShareSettings;
  readonly annotations: Annotations;
  readonly messages: Messages;
  readonly people: People;

  constructor({ settings, annotations, messages, people }: { settings: ShareSettings; annotations: Annotations; messages: Messages; people: People }) {
    this.settings = settings;
    this.annotations = annotations;
    this.messages = messages;
    this.people = people;
  }

  /**
   * The component of an application: its design catalog says which Features are on (specs), the notes' screenshots
   * are kept beside its data (app/data/screenshots/), and a note sent to the AI goes to its project's work/notes/.
   */
  static forApplication({ specs, project, dataFile, store, users, readRecord, logins, production }: {
    specs: string; project: string; dataFile: string; store: Store; users: UserStore; readRecord: RecordReader; logins: boolean; production: boolean;
  }): ShareComponent {
    const settings = ShareSettings.read(specs, { logins, production });
    const people = new People(users);
    return new ShareComponent({
      settings, people,
      annotations: new Annotations({
        store, readRecord, sharing: settings.sharedNotes,
        screenshots: new Screenshots(path.join(path.dirname(dataFile), "screenshots")),
        agent: new AgentNotes(project),
      }),
      messages: new Messages({ store, people, readRecord }),
    });
  }
}
