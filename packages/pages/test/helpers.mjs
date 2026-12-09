import fs from 'node:fs';
const json = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
export const model = () => json('../samples/hrdemo/model.json');
export const page = () => json('../samples/hrdemo/pages/employee-directory.page.json');
export const data = () => json('../samples/hrdemo/data/employee-directory.json');
