// Combine independent runs without pooling different fixtures or hiding mismatches.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const runs = process.argv.slice(2).map(file => JSON.parse(readFileSync(file)));
assert.equal(runs.length, 3, 'Pass three JSON reports from benchmark.mjs --native');
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const first = runs[0];
const outcome = ({ timings, nativeCpuUs, ...rest }) => rest;
for (const run of runs) {
  assert.deepEqual(run.host, first.host);
  assert.deepEqual(run.parity, first.parity);
  assert.deepEqual(run.fixtures.map(outcome), first.fixtures.map(outcome));
  assert.equal(run.blood.declined, 0);
  for (const k of ['rust', 'blood']) assert.equal(run.wasm[k].bytes, first.wasm[k].bytes);
}

const fixtures = first.fixtures.map((row, i) => {
  const series = runs.map(run => run.fixtures[i]);
  const timings = {};
  for (const key of ['js', 'rust', 'blood']) {
    const wall = series.map(r => r.timings[key].wallUs);
    const cpu = series.map(r => r.timings[key].cpuUs);
    timings[key] = { wallUs: median(wall), cpuUs: median(cpu), wallRuns: wall, cpuRuns: cpu };
  }
  const nativeCpuUs = {};
  for (const key of ['rust', 'blood']) {
    const samples = series.map(r => r.nativeCpuUs[key]);
    nativeCpuUs[key] = median(samples);
    nativeCpuUs[key + 'Runs'] = samples;
  }
  return { ...outcome(row), timings, nativeCpuUs };
});
assert.equal(fixtures.length, 13);
assert.ok(fixtures.every(f => f.identical), 'Refusing to summarize differing output');
for (const group of Object.values(first.parity)) assert.equal(group.identical, group.total);
const ratios = {
  jsOverBloodWall: fixtures.map(f => f.timings.js.wallUs / f.timings.blood.wallUs),
  bloodOverRustWall: fixtures.map(f => f.timings.blood.wallUs / f.timings.rust.wallUs),
  bloodOverRustNative: fixtures.map(f => f.nativeCpuUs.blood / f.nativeCpuUs.rust),
};
const summary = Object.fromEntries(Object.entries(ratios).map(([k, series]) =>
  [k, { median: Number(median(series).toFixed(3)), belowOne: series.filter(x => x < 1).length, count: series.length }]));
const report = {
  host: first.host, parity: first.parity, summary,
  runs: runs.map(({ wasm, blood }) => ({ wasm, blood })),
  fixtures,
};
console.log(JSON.stringify(report, null, 2));
