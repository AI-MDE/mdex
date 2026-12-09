// OWF's pages, on the 12-column grid, as trees (docs/layout.md §7): each converts, its panels the same, the rules kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fromGrid } from '../src/from-grid.js';
import { check, panelsOf } from '../src/tree.js';

const DIR = 'c:/bp/github/bpmnServer4/packages/bpmn-web/ui/page/pages/';
const here = fs.existsSync(DIR);
const shape = c => c.group ? { [c.group.presentation ?? c.group.orientation]: c.group.cells.map(shape), sizes: c.group.sizes } : c.panel || '·';
const gridPanels = p => [...new Set(JSON.stringify(p.blocks).match(/"panels?":(\[[^\]]*\]|"[^"]*")/g).flatMap(m => m.match(/"[\w-]+"/g).slice(1)).map(s => s.slice(1, -1)))];

test('every OWF page on the grid converts: its panels the same, the tree right', { skip: !here && 'bpmn-server is not beside this folder' }, () => {
    const pages = fs.readdirSync(DIR).map(f => [f, JSON.parse(fs.readFileSync(DIR + f, 'utf8'))]).filter(([, p]) => p.blocks);
    assert.equal(pages.length, 5);
    for (const [f, p] of pages) {
        const t = fromGrid(p);
        assert.deepEqual(check(t), [], f);
        assert.deepEqual(panelsOf(t).sort(), gridPanels(p).filter(n => !['dir', 'column', 'row'].includes(n)).sort(), f);
    }
});

test('Cases: the filters above; the list beside a column of the rest; Instance information and data side by side', () => {
    const t = fromGrid({ columns: 12, blocks: [
        { panel: 'caseFilters', x: 0, y: 0, w: 12 },
        { panel: 'caseList', x: 0, y: 1, w: 5, h: 3 },
        { panel: 'instanceHead', x: 5, y: 1, w: 7 },
        { panels: ['instanceInfo', 'instanceData'], together: true, x: 5, y: 2, w: 7 },
        { panels: ['scenarios', { panels: ['report', 'history'], dir: 'column' }], x: 5, y: 3, w: 7 },
    ] });
    assert.deepEqual(shape(t), { vertical: ['caseFilters', { horizontal: ['caseList', { vertical: ['instanceHead',
        { horizontal: ['instanceInfo', 'instanceData'], sizes: [50, 50] },
        { tabs: ['scenarios', { vertical: ['report', 'history'], sizes: ['auto', 'auto'] }], sizes: undefined }], sizes: ['auto', 'auto', 'auto'] }], sizes: [41.67, 58.33] }], sizes: ['auto', 'auto'] });
    assert.equal(t.id, 'root');
});

test('blocks that cannot be cut into rows and columns are said so', () => {
    assert.throws(() => fromGrid({ blocks: [
        { panel: 'a', x: 0, y: 0, w: 8 }, { panel: 'b', x: 8, y: 0, w: 4, h: 2 }, { panel: 'c', x: 0, y: 1, w: 4, h: 2 }, { panel: 'd', x: 4, y: 1, w: 4 }, { panel: 'e', x: 4, y: 2, w: 8 },
    ] }), /cannot be cut/);
});
