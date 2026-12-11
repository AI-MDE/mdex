// What a panel type gets from the framework (@omnibuilder/pages: Page.jsx, usePage.js, orchestrator.js view()), as far as
// this application's panels use it.

export type FieldView = {
  field: string; label: string; control: string; edit: boolean; bound: boolean;
  values?: string[]; options?: (string | { value: string; label: string })[];
};
export type RowView = { key: string; values: Record<string, unknown>; chosen: boolean; isNew: boolean; removed: boolean };
export type Right = { ok: boolean; op?: string; why?: string };
export type ListView = {
  name: string; type: string; entity: string; fields: FieldView[]; rows: RowView[]; actions: string[];
  may: { update: Right; add: Right; remove: Right };
};
export type PageApi = {
  view(name: string): ListView;
  choose(context: string, key: string): void;
  edit(panel: string, key: string, field: string, value: unknown): void;
  run(op: string, args: Record<string, unknown>, done?: string): Promise<void>;
  say(message: string): void;
  busy?: boolean;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PanelProps = { page: PageApi; name: string; spec: any; model: any };
