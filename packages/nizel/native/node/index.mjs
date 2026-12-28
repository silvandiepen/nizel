import { createRequire } from 'node:module';
import { Buffer } from 'node:buffer';
import { createNizelFactory } from '../../dist/use-nizel.js';
import { decodeAst } from '../../dist/wasm/ast-codec.js';
import { htmlToMarkdown as stockReverse } from '../../dist/html-to-markdown.js';

export * from '../../dist/index.js';

const addon = createRequire(import.meta.url)(`../target/${process.platform}-${process.arch}.node`);
const limit = 1024 * 1024;
const invalidUTF16 = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
function flags(options) {
  const links = options.autolinks;
  return Number(options.anchors !== false) |
    (links !== false && links?.enabled !== false ? 2 : 0) |
    (options.safe !== false ? 4 : 0) |
    (options.slugStyle === 'classic' ? 8 : 0);
}

export function createNativeBackend(engine = 'rust') {
  if (engine !== 'rust' && engine !== 'blood') throw new TypeError('Unknown Nizel engine');
  const experimental = engine === 'blood';
  if (experimental && !addon.blood) throw new Error('Experimental Blood was not built');
  const stats = { rendered: 0, parsed: 0, reversed: 0, delegated: 0 };

  function call(op, bits, source) {
    if (source.length > limit || invalidUTF16.test(source)) return undefined;
    const result = addon.convert(Number(experimental), op, bits, Buffer.from(source));
    if (typeof result !== 'number') return result;
    // JS represents lone surrogates, handles invalid entities and supports
    // documents above the native byte limit. Never disguise engine failures.
    if (result === -3 || result === -4 || result === -6) return undefined;
    // JS overflows its own stack far below this limit, after minutes of work.
    if (result === -8) throw new RangeError('Content is nested too deeply');
    throw new Error('Nizel native conversion failed (' + result + ')');
  }

  function render(source, options) {
    const bits = flags(options);
    if (options.plugins?.length || options.transforms?.length || options.unwrapStandaloneImages ||
        Object.keys(options.elements ?? {}).length || Object.keys(options.blocks ?? {}).length ||
        options.autolinks?.target || options.autolinks?.rel || (experimental && bits !== 7)) return undefined;
    const html = call(0, bits, source);
    if (html !== undefined) stats.rendered++;
    return html;
  }

  function parse(source, options) {
    if (experimental) throw new Error('Experimental Blood supports only default HTML within the native limit');
    const bytes = call(1, flags(options), source);
    if (!bytes) {
      stats.delegated++;
      return undefined;
    }
    stats.parsed++;
    return decodeAst(bytes, (node, content) => {
      node.value = options.blocks?.[node.name]?.parse?.({ name: node.name, args: node.args, props: node.props, content });
    });
  }

  function htmlToMarkdown(html, options) {
    if (experimental) throw new Error('Experimental Blood has no reverse converter');
    if (!options?.plugins?.length) {
      const result = call(2, options?.unsupported === 'drop' ? 16 : 0, html);
      if (result !== undefined) {
        stats.reversed++;
        return result;
      }
    }
    stats.delegated++;
    return stockReverse(html, options);
  }

  return { engine, stats, useNizel: createNizelFactory(render, parse, parse), htmlToMarkdown };
}

export const { useNizel, htmlToMarkdown, stats } = createNativeBackend();
