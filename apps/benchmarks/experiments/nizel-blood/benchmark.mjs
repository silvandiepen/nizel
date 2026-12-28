import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { tests } from 'commonmark-spec';
import { useNizel } from 'nizel';
import { createNizelFactory } from '../../../../packages/nizel/dist/use-nizel.js';
import { renderWasm } from '../../../../packages/nizel/dist/wasm/backend.js';
import { createBloodBackend } from './index.mjs';

const here = path => new URL(path, import.meta.url);
const read = path => readFileSync(here(path));
const median = ns => [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)];
const round = n => Number(n.toFixed(3));
const native = process.argv.includes('--native');
const verify = process.argv.includes('--verify');
const spec = {
  commonmark: tests.map(t => ({ id: t.number, source: t.markdown.replaceAll('→', '\t') })),
  gfm: JSON.parse(read('../../../../packages/nizel/test/fixtures/gfm-spec.json'))
    .map(t => ({ id: t.example, source: t.markdown })),
};
const names = [
  'small', 'code-heavy', 'readme', 'gfm', 'large', 'commonmark', 'kitchen-sink',
  'realistic/ai-review', 'realistic/nested-lists', 'realistic/tables',
  'realistic/readmes', 'realistic/tier1-subset', 'realistic/documentation',
];
const fixtures = names.map(name => ({ name, source: read('../../fixtures/' + name + '.md').toString() }));
const bytes = read('nizel.wasm');
const js = useNizel();
const blood = createBloodBackend(bytes);
// Require actual Rust output. An unavailable renderer must never silently time JS.
const rust = createNizelFactory((src, opts) => {
  const output = renderWasm(src, opts);
  if (output === undefined) throw new Error('Rust declined input');
  return output;
})();
const engines = { js, rust, blood: blood.useNizel() };
const results = {
  host: { node: process.version, os: process.platform, arch: process.arch, cpu: cpus()[0].model },
  wasm: {}, parity: {}, fixtures: [],
};
for (const [engine, module] of Object.entries({
  rust: read('../../../../packages/nizel/dist/wasm/engine.wasm'), blood: bytes,
})) {
  results.wasm[engine] = { bytes: module.length, gzip: gzipSync(module, { level: 9 }).length };
}

// Observe the existing Rust instance only at creation, with no per-call instrumentation.
let rustMemory;
const Instance = WebAssembly.Instance;
try {
  WebAssembly.Instance = class extends Instance {
    constructor(...args) {
      super(...args);
      rustMemory = this.exports.memory;
    }
  };
  await rust.html('warm up');
} finally {
  WebAssembly.Instance = Instance;
}
assert.ok(rustMemory);
for (const [name, data] of Object.entries(spec)) {
  const mismatches = [];
  for (const { id, source } of data) {
    const expected = await js.html(source);
    assert.equal(await rust.html(source), expected, 'Rust mismatch ' + name + ' ' + id);
    if (await engines.blood.html(source) !== expected) mismatches.push(id);
  }
  results.parity[name] = { total: data.length, identical: data.length - mismatches.length, mismatches };
  console.log(name, results.parity[name].identical, '/', data.length);
}

// Time complete .html() calls including metadata, encoding, ABI and decoding.
async function sample(engine, source, iterations, expected) {
  const start = performance.now();
  const cpu = process.cpuUsage();
  let last;
  for (let i = 0; i < iterations; i++) last = await engine.html(source);
  const { user, system } = process.cpuUsage(cpu);
  const elapsed = performance.now() - start;
  assert.equal(last, expected);
  return { wall: elapsed * 1000 / iterations, cpu: (user + system) / iterations };
}

async function timed(source, output) {
  const keys = Object.keys(engines);
  const samples = { js: [], rust: [], blood: [] };
  const count = {};
  for (const key of keys) {
    const render = n => sample(engines[key], source, n, output[key]);
    await render(15);
    let n = 1;
    while (n < 65536 && (await render(n)).wall * n < 12000) n *= 2;
    count[key] = n;
  }
  for (let round = 0; round < 9; round++) {
    for (const key of keys) {
      samples[key].push(await sample(engines[key], source, count[key], output[key]));
    }
    keys.push(keys.shift());
  }
  return Object.fromEntries(keys.map(k => [k, {
    iterations: count[k],
    wallUs: round(median(samples[k].map(s => s.wall))),
    cpuUs: round(median(samples[k].map(s => s.cpu))),
  }]));
}

function nativeSample(prepared, output) {
  const run = spawnSync(fileURLToPath(here('native')), [], { input: prepared, maxBuffer: 32 * 1024 * 1024 });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, 'Native failed ' + run.stderr);
  const samples = run.stderr.toString().trim().split('\n').map(line => line.split(' ').map(Number));
  const lengths = samples.pop();
  assert.equal(samples.length, 9);
  assert.deepEqual(lengths, [Buffer.byteLength(output.rust), Buffer.byteLength(output.blood)]);
  assert.deepEqual(run.stdout.subarray(0, lengths[0]), Buffer.from(output.rust), 'Rust native vs Wasm');
  assert.deepEqual(run.stdout.subarray(lengths[0]), Buffer.from(output.blood), 'Blood native vs Wasm');
  return { rust: round(median(samples.map(pair => pair[0]))), blood: round(median(samples.map(pair => pair[1]))) };
}

for (const { name, source } of fixtures) {
  const output = {};
  for (const [k, engine] of Object.entries(engines)) output[k] = await engine.html(source);
  assert.equal(output.js, output.rust, name);
  const row = { name, bytes: Buffer.byteLength(source), identical: output.js === output.blood };
  if (!row.identical) {
    let i = 0;
    while (output.js[i] === output.blood[i]) i++;
    row.firstDifference = { offset: i, js: output.js.slice(i, i + 48), blood: output.blood.slice(i, i + 48) };
  }
  if (!verify) {
    row.timings = await timed(source, output);
    if (native) {
      // Use the exact bytes given to the backends after Nizel frontmatter and templates.
      const prepared = await createNizelFactory(src => src)().html(source);
      row.nativeCpuUs = nativeSample(prepared, output);
    }
  }
  console.log(name, row.identical ? 'exact' : 'different', row.timings && Object.values(row.timings).map(t => t.wallUs), row.nativeCpuUs);
  results.fixtures.push(row);
}
assert.equal(blood.stats.declined, 0);
results.wasm.rust.linearBytes = rustMemory.buffer.byteLength;
results.wasm.blood.linearBytes = blood.memory.buffer.byteLength;
results.blood = blood.stats;
console.log(results.wasm, results.blood);
if (verify) {
  const previous = JSON.parse(read('results.json'));
  assert.deepEqual(results.parity, previous.parity);
  assert.deepEqual(results.fixtures, previous.fixtures.map(({ timings, nativeCpuUs, ...row }) => row));
} else {
  writeFileSync(here('local.json'), JSON.stringify(results, null, 2) + '\n');
}
