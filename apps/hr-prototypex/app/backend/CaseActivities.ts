// Application rules, run within the runtime's write transaction. Timestamps come from the server.
type Row = Record<string, any>;
type Context = { current?: Row; get(entity: string, id: string): Promise<Row | undefined>; records(entity: string): Promise<Row[]> };
const refuse = (message: string) => ({ passed: false as const, message });
const present = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const objectTypes = new Set(['Employee', 'Client', 'Project', 'ProjectAssignment', 'PerformanceReview', 'ClientContact']);

export function caseDetails(record: Row) {
  if (!present(record.title)) return refuse('Give the case a title.');
  return true;
}
export async function caseObject(record: Row, _input: Row, context: Context) {
  if (typeof record.objectId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.objectId)) return refuse('Choose an existing business record.');
  if (!objectTypes.has(record.objectType)) return refuse('Choose a supported business object type.');
  if (!await context.get(record.objectType, record.objectId)) return refuse('The related business object no longer exists.');
  const duplicate = (await context.records('CaseObject')).some(r => r.id !== record.id && r.case === record.case && r.objectType === record.objectType && r.objectId === record.objectId);
  return duplicate ? refuse('This object is already linked to the case.') : true;
}
export function activityDetails(record: Row, _input: Row, context: Context) {
  if (!present(record.title)) return refuse('Give the activity a title.');
  if (!['created', 'completed'].includes(record.status)) return refuse('Activity status must be created or completed.');
  if (record.assignedEmployee && record.assignedContact) return refuse('Assign an Employee or a Contact, not both.');
  if (record.type != null && typeof record.type !== 'string') return refuse('Activity type must be text.');
  const current = context.current;
  if (!current) {
    if (record.status !== 'created') return refuse('A new activity must start as created.');
    record.processedAt = null;
  } else {
    if (record.case !== current.case) return refuse('An activity cannot move to another case.');
    if (current.status === 'completed' && record.status !== 'completed') return refuse('A completed activity cannot reopen.');
    record.processedAt = current.status === 'completed' ? current.processedAt : record.status === 'completed' ? new Date().toISOString() : null;
  }
  return true;
}
export function commentDetails(record: Row) {
  return present(record.text) ? true : refuse('Enter a comment before saving.');
}
