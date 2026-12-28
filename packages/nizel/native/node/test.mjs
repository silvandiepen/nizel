import assert from 'node:assert/strict';
import test from 'node:test';
import * as js from '../../dist/index.js';
import { createNativeBackend, stats, useNizel } from './index.mjs';
import { spec, fixtures } from '../../../../apps/benchmarks/experiments/nizel-blood/corpus.mjs';

const corpus = [...spec.commonmark, ...spec.gfm, ...fixtures];
const withBlood = process.env.TEST_BLOOD === '1';

test('public defaults use Rust even in a dual-engine build', async () => {
  assert.equal(createNativeBackend().engine, 'rust');
  assert.equal(await useNizel().html('Hello'), '<p>Hello</p>');
  assert.equal(stats.rendered, 1);
  assert.throws(() => createNativeBackend('oops'), /Unknown/);
  if (!withBlood) assert.throws(() => createNativeBackend('blood'), /not built/);
});

test('default HTML is byte-identical on every spec and document with no fallback', async () => {
  const stock = js.useNizel();
  for (const name of withBlood ? ['rust', 'blood'] : ['rust']) {
    const backend = createNativeBackend(name);
    const app = backend.useNizel();
    for (const { source, id, name: doc } of corpus) {
      assert.equal(await app.html(source), await stock.html(source), name + ' ' + (doc ?? id));
    }
    assert.deepEqual(backend.stats, { rendered: 1337, parsed: 0, reversed: 0, delegated: 0 });
    if (name === 'blood') {
      await assert.rejects(app.html('example', { safe: false }), /default HTML/);
      await assert.rejects(app.ast('example'), /default HTML/);
      assert.throws(() => backend.htmlToMarkdown('<p>example</p>'), /reverse/);
    }
  }
});

test('Rust structured parsing and reverse conversion match stock Nizel', async () => {
  const native = createNativeBackend();
  const app = native.useNizel();
  const stock = js.useNizel();
  for (const { source, id } of [...spec.commonmark, ...spec.gfm]) {
    const result = await app(source);
    assert.deepEqual(result, await stock(source), 'processor ' + id);
    assert.equal(native.htmlToMarkdown(result.html), js.htmlToMarkdown(result.html), 'reverse ' + id);
  }
  assert.equal(native.stats.parsed, 1324);
  assert.equal(native.stats.reversed, 1324);
  assert.equal(native.stats.delegated, 0);
});

test('Girk-style processor runs JS callbacks once around the native AST', async () => {
  const native = createNativeBackend();
  const calls = [];
  const opts = {
    safe: false,
    elements: { img: { class: 'image' } },
    plugins: [{ name: 'hooks', hooks: {
      beforeParse: source => { calls.push('before'); return source; },
      afterParse: ast => { calls.push('parsed'); return ast; },
      afterRender: html => { calls.push('render'); return html + '!'; },
    } }],
    blocks: { article: { name: 'article', parse({ args }) {
      calls.push('article');
      return { rawOptions: args.join(' ') };
    } } },
  };
  const source = '---\ntitle: Title\n---\n# {{ meta.title }}\n\n::article blue\nHello **world**\n::\n\n![abc](/a.jpg)';
  const app = native.useNizel(opts);
  const stock = js.useNizel(opts);
  const expected = await stock(source);
  calls.length = 0;
  assert.deepEqual(await app(source), expected);
  assert.deepEqual(calls, ['before', 'article', 'parsed', 'render']);
  assert.equal(await app.html(source), expected.html);
  for (const method of ['ast', 'parse', 'text']) assert.deepEqual(await app[method](source), await stock[method](source));
  assert.deepEqual(native.stats, { parsed: 5, rendered: 0, delegated: 0, reversed: 0 });
});

test('host-only inputs and reverse plugins use the stock semantics and count delegation', async () => {
  const native = createNativeBackend();
  const app = native.useNizel();
  const stock = js.useNizel();
  for (const source of ['a' + String.fromCharCode(0xd800) + 'b', 'é'.repeat(524289)]) {
    assert.equal(await app.html(source), await stock.html(source));
  }
  const opts = { plugins: [{ htmlToMarkdown: node => node.tag === 'p' ? 'yes' : undefined }] };
  assert.equal(native.htmlToMarkdown('<p>test</p>', opts), 'yes');
  assert.throws(() => native.htmlToMarkdown('&#99999999;'), RangeError);
  assert.equal(native.stats.delegated, 4);
});

test('deep nesting converts natively and excessive nesting throws instead of crashing', async () => {
  const native = createNativeBackend();
  const app = native.useNizel();
  const quote = '> '.repeat(400) + 'x';
  const html = await app.html(quote);
  assert.equal(html, await js.useNizel().html(quote));
  assert.equal(native.htmlToMarkdown(html), js.htmlToMarkdown(html));
  // Deeper than the JavaScript engine can go.
  const deep = '> '.repeat(3000) + 'x';
  assert.equal(native.htmlToMarkdown(await app.html(deep)), deep);
  assert.equal(native.stats.delegated, 0);

  const excessive = '> '.repeat(20000) + 'x';
  await assert.rejects(app.html(excessive), RangeError);
  await assert.rejects(app.ast('- '.repeat(20000) + 'x'), RangeError);
  assert.throws(() => native.htmlToMarkdown('<div>'.repeat(20000)), RangeError);
  assert.equal(await app.html('> ok'), await js.useNizel().html('> ok'));
});
