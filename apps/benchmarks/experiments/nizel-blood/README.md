# Nizel in Blood

**Keep the Rust engine.** On nine fixtures with identical HTML, Blood Wasm took a median 1.33 times as long as Rust Wasm. It beat JavaScript on all nine, with a median speedup of 5.45×. Compiling both engines natively also gave Rust the overall advantage.

The most promising exception was the 2 KB mixed Markdown fixture. Blood took 33 µs versus Rust's 62 µs in Node and won in all three runs. The 104 KB documentation subset went the other way in all three runs, with medians of 3.97 ms for Blood and 2.98 ms for Rust. Document size alone would be a poor rule for choosing an engine.

## What runs in Blood

The standalone command and both library targets share [one renderer](engine/main.blood). It consumes block and inline events from Blood 0.0.25's md package and implements Nizel HTML conventions for headings, duplicate IDs, links, tasks, lists, tables, quotes, fenced code and escaping. The build generates a Latin transliteration table from the workspace's @sil/case.

The [Wasm adapter](index.mjs) plugs into Nizel's existing HTML backend. JavaScript prepares metadata and templates. Structured results, ASTs, reverse conversion, plugins, transforms and custom renderer options still use the existing JavaScript implementation. The CLI takes raw Markdown only. This is an opt-in experiment for trusted test documents. No default engine, published entry point or release configuration changes.

## Results on 28 December 2026

All times are microseconds per document. Lower is better. The first three columns measure elapsed time in Node. The last two measure native CPU time and should only be compared to each other.

| Fixture | JS | Rust Wasm | Blood Wasm | Rust native | Blood native |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small | 83.4 | 7.0 | 15.3 | 1.2 | 3.4 |
| Code heavy | 31.4 | 4.1 | 8.9 | 2.0 | 4.7 |
| README | 69.6 | 6.8 | 18.3 | 5.9 | 12.0 |
| GFM | 71.2 | 11.0 | 12.7 | 7.0 | 5.6 |
| Large (2 KB) | 361.4 | 62.4 | 33.1 | 59.4 | 19.5 |
| AI review (5 KB) | 605.1 | 42.2 | 61.8 | 30.8 | 32.0 |
| Tables (21 KB) | 2133.1 | 210.6 | 216.3 | 158.3 | 112.3 |
| Collected READMEs (62 KB) | 8237.9 | 1965.9 | 2209.0 | 1270.5 | 1694.1 |
| Tier 1 subset (104 KB) | 11386.2 | 2983.8 | 3966.6 | 406.0 | 1150.3 |

Blood won 1 of 9 Wasm comparisons and 3 of 9 native comparisons by median time. Some results were close, particularly the table fixture in Node. The [full data](results.json) includes individual run medians and all four excluded fixtures.

| Wasm measurement | Rust | Blood |
| --- | ---: | ---: |
| Module bytes | 405,013 | 659,692 |
| Gzip bytes, level 9 | 168,948 | 216,315 |
| Linear memory after workload | 4.31 MiB | 3.13 MiB |

Blood used fewer allocated Wasm pages in these runs. This measures linear memory capacity only. It excludes JS heap, compiled code and native RSS. The Rust module includes AST and reverse operations which the smaller feature set in Blood lacks.

## Compatibility

We compared the default HTML with JavaScript Nizel, byte for byte. These are parity counts against Nizel's behavior, including safe mode, rather than conformance scores against the specifications' expected HTML.

| Input set | Rust Wasm | Blood Wasm |
| --- | ---: | ---: |
| CommonMark 0.31.2 | 652/652 | 632/652 |
| GFM 0.29 | 672/672 | 647/672 |
| Repository fixtures | 13/13 | 9/13 |

The four exclusions are the combined CommonMark document (HTML comment boundaries), kitchen sink (custom blocks), nested lists (paragraph wrapping) and full documentation (inline code and link parsing). The spec differences include HTML blocks, URL schemes, table recognition and autolinks. The prototype does not detect all semantic differences at runtime. The verification command locks in the known differences so any change can be reviewed. No Blood fallback occurred during the measured runs. Each native build reproduced its own Wasm output on every benchmark fixture.

## Run it

Tested with Linux x86-64, Intel Xeon Platinum 8573C, Node 24.24.0, Rust 1.101.0 with wasm32-unknown-unknown, [Blood 0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25), Clang and wasm-ld 23.1.9. The optional native comparison uses Linux shared libraries and a C compiler. The script downloads the pinned Blood package sources and checks the archive checksum. Generated sources and build products are ignored.

From the repository root, run

```sh
npm ci
rustup target add wasm32-unknown-unknown
npm run build --workspace nizel
cd apps/benchmarks/experiments/nizel-blood
bash build.sh --native
printf '# Niżel\n\nHello **world**.\n' | ./nizel-blood
node --test test.mjs
node benchmark.mjs --verify
node benchmark.mjs --native
```

Omit both --native flags for the CLI and Wasm comparison alone. The CLI accepts one UTF-8 document up to 1 MiB on stdin. Use the adapter from this directory with Node 24.

```js
import { readFileSync } from 'node:fs';
import { createBloodBackend } from './index.mjs';

const { useNizel, stats } = createBloodBackend(readFileSync('nizel.wasm'));
console.log(await useNizel().html('# Hello **world**'));
console.log(stats);
```

## Measurement method

The baseline is silvandiepen/nizel at bff3575. Three fresh Node processes each take the median of nine warm batches per fixture, rotating engine order. Timings include the complete .html() call, UTF-8 transfers and decoding. Module loading and compilation are excluded. The native harness alternates engines over nine batches of at least 12 ms each, using the same prepared input, including ABI buffer handling and excluding file I/O. The reported time is the median across the three process medians. Summary ratios give each exact fixture equal weight. Shared host scheduling caused variation, so small differences should be rechecked on the target device. No Apple device was measured.

To repeat the three-run summary without changing the recorded baseline, run

```sh
work=$(mktemp -d)
for i in 1 2 3; do
  node benchmark.mjs --native && cp local.json "$work/$i.json" || exit 1
done
node summarize.mjs "$work/1.json" "$work/2.json" "$work/3.json" > local.json
```
