import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tests } from 'commonmark-spec';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
export const spec = {
  commonmark: tests.map(t => ({ id: t.number, source: t.markdown.replaceAll('→', '\t') })),
  gfm: JSON.parse(read('../../../../packages/nizel/test/fixtures/gfm-spec.json'))
    .map(t => ({ id: t.example, source: t.markdown })),
};
const names = [
  'small', 'code-heavy', 'readme', 'gfm', 'large', 'commonmark', 'kitchen-sink',
  'realistic/ai-review', 'realistic/nested-lists', 'realistic/tables',
  'realistic/readmes', 'realistic/tier1-subset', 'realistic/documentation',
];
export const fixtures = names.map(name => ({ name, source: read('../../fixtures/' + name + '.md') }));

assert.equal(spec.commonmark.length, 652);
assert.equal(spec.gfm.length, 672);
assert.equal(new Set(names).size, 13);
