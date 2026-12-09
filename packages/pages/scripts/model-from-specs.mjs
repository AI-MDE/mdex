// node scripts/model-from-specs.mjs <app folder> <model.json>: an MDE application's model read from its specs (src/model-from-specs.js).
import fs from 'node:fs';
import { modelFromSpecs } from '../src/model-from-specs.js';

const [app, out] = process.argv.slice(2);
if (!app || !out) { console.error('usage: model-from-specs.mjs <app folder> <model.json>'); process.exit(1); }
fs.writeFileSync(out, JSON.stringify(modelFromSpecs(app), null, 2) + '\n');
console.log(`${out}: ${Object.keys(JSON.parse(fs.readFileSync(out, 'utf8')).entities).length} entities`);

