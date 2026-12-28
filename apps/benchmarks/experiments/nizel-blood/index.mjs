// Opt-in experiment. Nothing here is loaded by the npm package.
import { createNizelFactory } from '../../../../packages/nizel/dist/use-nizel.js';

export function createBloodBackend(bytes) {
  const { exports: e } = new WebAssembly.Instance(new WebAssembly.Module(bytes));
  e.__wasm_call_ctors?.();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let address = 0, capacity = 0;
  const stats = { rendered: 0, declined: 0, retries: 0 };
  function reserve(size) {
    if (capacity >= size) return;
    if (address) e.blood_free(address, capacity);
    capacity = 0;
    const next = 2 ** Math.ceil(Math.log2(Math.max(1024, size)));
    address = e.blood_alloc(next, 16) >>> 0;
    if (!address) throw new RangeError('Cannot reserve Blood buffers');
    capacity = next;
  }

  function render(source, options) {
    // Foreign hooks, unsafe mode and custom rendering stay on the stock path.
    const links = options.autolinks;
    if (source.length > 1024 * 1024 || !source.isWellFormed() ||
        options.safe === false || options.anchors === false || options.slugStyle === 'classic' ||
        options.plugins?.length || options.transforms?.length || options.unwrapStandaloneImages ||
        Object.keys(options.blocks ?? {}).length || Object.keys(options.elements ?? {}).length ||
        links === false || links?.enabled === false || Object.keys(links ?? {}).some(k => k !== 'enabled')) {
      stats.declined++;
      return undefined;
    }
    let size = 5 * source.length + 256;
    for (;;) {
      reserve(size);
      const input = new Uint8Array(e.memory.buffer, address, source.length * 3);
      const { written } = encoder.encodeInto(source, input);
      const start = address + written;
      const length = e.nizel_render(address, written, start, capacity - written) >>> 0;
      if (length <= capacity - written) {
        stats.rendered++;
        return decoder.decode(new Uint8Array(e.memory.buffer, start, length));
      }
      if (length > 64 * 1024 * 1024) throw new RangeError('Unexpected Blood output size');
      stats.retries++;
      size = length + written;
    }
  }
  return { useNizel: createNizelFactory(render), stats, memory: e.memory };
}
