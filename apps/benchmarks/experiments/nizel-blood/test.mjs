import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createNizelFactory } from '../../../../packages/nizel/dist/use-nizel.js';
import { fixtures, spec } from './corpus.mjs';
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

test('native CLI matches default Nizel on every prepared spec and fixture', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const exe = fileURLToPath(new URL('nizel-blood', import.meta.url));
  const prepare = createNizelFactory(src => src)();
  const js = useNizel();
  for (const [group, cases] of Object.entries({ ...spec, fixtures })) {
    for (const { name, id, source } of cases) {
      const input = await prepare.html(source);
      const expected = await js.html(source);
      const actual = execFileSync(exe, { input, encoding: 'utf8' });
      assert.equal(actual, expected, group + ' ' + (name ?? id));
    }
  }
});

test('forward references and duplicate IDs survive large batches', async () => {
  const backend = make();
  const body = '# Heading\n\nParagraph with a long line for repeated batch boundaries.\n\n'.repeat(140);
  for (const src of [body, '[forward][ref]\n\n' + body + '[ref]: /page']) {
    assert.equal(await backend.useNizel().html(src), await useNizel().html(src));
  }
  assert.equal(backend.stats.rendered, 2);
});

// Keep the same PRNG sequence as packages/nizel/test/wasm-parity.test.mjs.
// Each reverse example there also consumes seven draws between Markdown inputs.
test('Blood renders the 3,000 generated Nizel forward examples without fallback', async () => {
  const backend = make();
  const app = backend.useNizel();
  const js = useNizel();
  const tokens = ['Some words', '**bold**', '*emphasis*', '"quotes"', '123', 'Accent café',
    '[ref](/doc)', '<em>HTML</em>', 'a_b', ':colon', '&amp;', '- marker'];
  let state = 21473;
  const random = count => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % count;
  for (let i = 0; i < 3000; i++) {
    const source = 'A ' + Array.from({ length: 7 }, () => tokens[random(i % 2 ? 5 : tokens.length)]).join(' ');
    assert.equal(await app.html(source), await js.html(source), source);
    for (let j = 0; j < 7; j++) random(12);
  }
  assert.equal(backend.stats.rendered, 3000);
  assert.equal(backend.stats.declined, 0);
});

test('direct rendering preserves boundaries when the block scanner takes over', async () => {
  const backend = make();
  const app = backend.useNizel();
  const js = useNizel();
  const cases = [
    '# Title\n\n- one\n- two\n\n# Title',
    'Words here\n---\n\nWords here',
    '- one\n\n- two\n  with a continuation',
    '- one\n- two\n\n  a second paragraph',
    'A **word**, *more* and [a link](https://example.org).',
    'See [a link](https://example.org/?a=1&b=2) and [more][ref].\n\n[ref]: /there',
    'Example:\n\n```js\nconst s = `test`;\n```\n\n# Example',
    'A <span title="`no`">word</span> and `code`.',
    'A [link](javascript:alert(1)) and **more**',
    'A single line\r\n\r\n# Heading\r\n',
    '# Repeated\n\n::note\n# Repeated\n::\n\n# Repeated',
  ];
  for (const source of cases) assert.equal(await app.html(source), await js.html(source), source);
  assert.equal(backend.stats.rendered, cases.length);
});
