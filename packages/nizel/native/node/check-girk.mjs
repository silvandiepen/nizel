// Run in a disposable Girk checkout containing the --as-default archive.
// Keep the real Girk processor and plugin configuration for both paths.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

if (!process.argv[2]) throw new Error('Pass a Girk checkout with the native default archive installed');
const root = resolve(process.argv[2]);
const stock = 'nizel-stock-' + randomUUID();
const alias = join(root, 'node_modules', stock);
mkdirSync(alias);
try {
  writeFileSync(join(alias, 'package.json'), JSON.stringify({ name: stock, type: 'module', main: 'index.js' }));
  writeFileSync(join(alias, 'index.js'), 'export * from "../nizel/dist/index.js";\n');
  for (const name of ['girk', 'girk-sdk']) {
    const cwd = join(root, 'packages', name);
    const base = 'src/libs/' + stock;
    const processor = readFileSync(join(cwd, 'src/libs/markdown.ts'), 'utf8');
    const test = `
import { readFileSync, readdirSync } from 'node:fs';
import { test, expect } from 'vitest';
import { toHtml as js } from './${stock}';
import { toHtml as native } from './markdown';
import { stats } from 'nizel/native';
test('Girk feature documents', async () => {
  const root = '../../apps/docs/features/';
  const files = readdirSync(root, { recursive: true }).filter(p => String(p).endsWith('.md')).sort();
  expect(files.length).toBeGreaterThan(0);
  const inputs = files.map(file => readFileSync(root + file, 'utf8'));
  const before = stats.parsed;
  for (const [i, src] of inputs.entries()) expect(await native(src), String(files[i])).toEqual(await js(src));
  expect(stats.parsed - before).toBe(inputs.length);
  const times = [[], []];
  for (let i = 0; i < 9; i++) for (const j of (i % 2 ? [1, 0] : [0, 1])) {
    const start = performance.now();
    for (const input of inputs) await [js, native][j](input);
    times[j].push(performance.now() - start);
  }
  expect(stats.delegated).toBe(0);
  expect(stats.parsed - before).toBe(10 * inputs.length);
  console.log('Documents', files.length, 'JS and Rust medians in ms', times.map(x => x.sort((a, b) => a - b)[4]), stats);
}, 90000);
`;
    try {
      writeFileSync(join(cwd, base + '.ts'), processor.replaceAll('"nizel"', JSON.stringify(stock)), { flag: 'wx' });
      writeFileSync(join(cwd, base + '.test.ts'), test, { flag: 'wx' });
      execFileSync(join(root, 'node_modules/.bin/vitest'), ['run', base + '.test.ts', '--disableConsoleIntercept'], { cwd, stdio: 'inherit' });
    } finally {
      for (const ext of ['.ts', '.test.ts']) rmSync(join(cwd, base + ext), { force: true });
    }
  }
} finally {
  rmSync(alias, { recursive: true, force: true });
}
