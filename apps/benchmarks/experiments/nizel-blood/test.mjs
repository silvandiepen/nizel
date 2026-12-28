import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { useNizel } from 'nizel';
import { createBloodBackend } from './index.mjs';

const bytes = readFileSync(new URL('nizel.wasm', import.meta.url));
const make = () => createBloodBackend(bytes);

test('default rendering uses Blood after frontmatter and templates', async () => {
  const backend = make();
  const source = '---\ntitle: Niżel\n---\n# {{ meta.title }}\n\n## Nizel\n\n[doc](/café)\n\n- [x] done';
  assert.equal(await backend.useNizel().html(source), await useNizel().html(source));
  assert.equal(backend.stats.rendered, 1);
});

test('custom options decline and structured results still use Nizel', async () => {
  const backend = make();
  const app = backend.useNizel();
  const src = '# Hello **there**';
  for (const opts of [{ anchors: false }, { autolinks: false }, { safe: false },
      { plugins: [{ name: 'example', hooks: { afterRender: html => html + '!' } }] }]) {
    assert.equal(await app.html(src, opts), await useNizel().html(src, opts));
  }
  assert.equal(backend.stats.declined, 4);
  assert.deepEqual(await app(src), await useNizel()(src));
  assert.equal(backend.stats.rendered, 0);
});

test('escaped markup, code metadata, nested images and repeated buffer reuse', async () => {
  const backend = make();
  const app = backend.useNizel();
  const ref = useNizel();
  for (const src of ['', '<script>alert(1)</script>', '[link](javascript:alert(1))',
    '![a " **b**](/image "example")', '~~~ts filename="a.ts"\nconst a = 1;\n~~~',
    '▶ 🎮 Հայերեն', '> '.repeat(256) + 'text', '# Back to small', '']) {
    assert.equal(await app.html(src), await ref.html(src));
  }
  assert.ok(backend.stats.retries > 0);
  assert.equal(backend.stats.declined, 0);
});

test('native executable accepts UTF-8 Markdown and matches Wasm on the fixtures', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const backend = make();
  const app = backend.useNizel({ frontmatter: false, template: false });
  const exe = fileURLToPath(new URL('nizel-blood', import.meta.url));
  const { fixtures } = JSON.parse(readFileSync(new URL('results.json', import.meta.url)));
  for (const { name } of fixtures) {
    const input = readFileSync(new URL('../../fixtures/' + name + '.md', import.meta.url), 'utf8');
    const actual = execFileSync(exe, { input, encoding: 'utf8' });
    assert.equal(actual, await app.html(input), name);
  }
  assert.equal(backend.stats.rendered, fixtures.length);
});
