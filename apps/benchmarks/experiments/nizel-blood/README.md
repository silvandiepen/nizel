# Nizel in Blood

Blood now matches default Nizel HTML on all 1,337 benchmark inputs. Its Wasm download is 24% smaller than the current Rust module with gzip. With each document weighted equally, Blood took 2.1% less elapsed time in Node and 10.1% less CPU time natively at the median. The Node result is close enough to treat as a tie. Keep Rust as the production engine while Blood lacks equivalent features.

## What runs in Blood

The CLI, shared library and Wasm use [one renderer](engine/main.blood). The [adapter](index.mjs) plugs into the existing Nizel HTML backend. JavaScript prepares frontmatter and templates. Blood owns Markdown parsing and HTML serialization for the measured calls. The CLI reads raw Markdown, so its parity test sends it the prepared input.

This is an opt-in experiment for trusted documents. Structured results, ASTs, reverse conversion, plugin pipelines and custom rendering options still use Nizel's existing JavaScript paths. No production package entry point or default has changed. No result here establishes parity on arbitrary inputs or those unported paths.

## Why the first build was bigger

| Wasm measurement | Rust | Initial Blood | Optimized Blood |
| --- | ---: | ---: | ---: |
| Module bytes | 405,013 | 659,692 | 353,426 |
| Code section bytes | 363,520 | 579,409 | 294,332 |
| Data section bytes | 40,616 | 79,278 | 58,338 |
| Gzip bytes, level 9 | 168,948 | 216,315 | 128,311 |
| Linear memory after workload | 4.31 MiB | 3.13 MiB | 3.00 MiB |

Executable code accounted for 215,889 of the 254,679 extra uncompressed bytes in the first build. The general Markdown streaming interface also routed HTML, ANSI and source location logic. The [new entry point](events.blood) feeds the block scanner directly and reuses batches between complete blocks where forward references allow it. The [direct renderer](engine/simple.blood) handles unambiguous headings, paragraphs, code, links and lists, handing complex input to the full Blood parser. Both recorded Blood builds use speed optimization. The size reduction survives without switching to size-first compiler flags.

Rust also includes AST and reverse operations. Repeat the size comparison with those features implemented before making a shipping decision. Linear memory measures Wasm page capacity only and excludes JS heap, native RSS and compiled code.

## Parity checks

| Default HTML vs JavaScript Nizel | Initial Blood Wasm | Final Blood Wasm | Final Blood CLI | Rust Wasm |
| --- | ---: | ---: | ---: | ---: |
| CommonMark 0.31.2 | 632/652 | 652/652 | 652/652 | 652/652 |
| GFM 0.29 | 647/672 | 672/672 | 672/672 | 672/672 |
| Repository documents | 9/13 | 13/13 | 13/13 | 13/13 |

The reference is Nizel's byte-for-byte output, including its safe mode conventions. The upstream specifications' example HTML is a different reference. The original differences included raw HTML, URL handling, nested lists, references, table boundaries and Nizel custom blocks. The [verification command](benchmark.mjs) fails if any case differs or bypasses Blood. No fixture is excluded. The [integration tests](test.mjs) also check 3,000 deterministic forward examples from the repository's Wasm parity suite, ambiguous block boundaries, repeated IDs, buffer growth and intentional declines outside default rendering.

## Results on 28 December 2026

All times are microseconds per document. Lower is better. The first three timing columns measure elapsed time in Node. The final two measure native CPU time and should only be compared to each other.

| Fixture | Input bytes | JS | Rust Wasm | Blood Wasm | Rust native | Blood native |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| small | 191 | 29.75 | 2.43 | 2.41 | 0.99 | 0.89 |
| code-heavy | 700 | 22.30 | 3.06 | 3.59 | 1.43 | 1.50 |
| readme | 997 | 51.22 | 5.17 | 8.52 | 3.11 | 6.13 |
| gfm | 559 | 51.91 | 8.54 | 7.57 | 6.20 | 3.94 |
| large | 2093 | 370.55 | 84.17 | 27.87 | 50.26 | 17.37 |
| commonmark | 44361 | 8066.71 | 1779.04 | 1053.66 | 1604.61 | 689.12 |
| kitchen-sink | 7528 | 1045.70 | 220.93 | 75.67 | 176.65 | 45.18 |
| realistic/ai-review | 5278 | 438.14 | 39.00 | 44.99 | 24.90 | 30.63 |
| realistic/nested-lists | 29110 | 3423.15 | 402.57 | 241.38 | 388.62 | 145.85 |
| realistic/tables | 21332 | 1972.32 | 227.03 | 169.88 | 221.50 | 100.46 |
| realistic/readmes | 61565 | 7982.78 | 2059.16 | 2230.34 | 383.88 | 410.86 |
| realistic/tier1-subset | 104393 | 12389.76 | 3451.16 | 3928.55 | 288.32 | 642.98 |
| realistic/documentation | 180983 | 23260.01 | 4534.40 | 4437.12 | 1603.63 | 1623.95 |

Blood wins 8 of 13 Wasm and 7 of 13 native comparisons by median time. It beats JavaScript on all 13 with a median speedup of 7.66×. The strongest wins include the mixed Markdown, kitchen sink and nested list fixtures. Rust wins the README and Tier 1 subset benchmarks, including a 2.23× native time penalty for Blood on the subset. Document size alone does not predict the winner. The [recorded data](results.json) includes individual run medians and fallback counts. The [first experiment](https://github.com/silvandiepen/nizel/blob/137012cb84693cfbdd1c323e7e8fae9d3e5833e9/apps/benchmarks/experiments/nizel-blood/results.json) had only nine comparable documents, so its aggregate speed ratio used a different set.

## Run it

Tested with Linux x86-64, Intel Xeon Platinum 8573C, Node 24.24.0, Rust 1.101.0 with wasm32-unknown-unknown, [Blood 0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25), Clang and wasm-ld 23.1.9. The optional native comparison uses Linux shared libraries and a C compiler. The script downloads the pinned Blood package sources and checks the archive checksum. It applies [a local compatibility patch](md.patch) in a fresh extraction using patch. See the [upstream MIT license](BLOOD-LICENSE.txt). Generated sources and build products are ignored.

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

The baseline is silvandiepen/nizel at bff3575. Three fresh Node processes each take the median of nine warm batches per fixture, rotating engine order. Timings include the complete .html() call, UTF-8 transfers and decoding. Module loading and compilation are excluded. The native harness alternates engines over nine batches of at least 12 ms each, using the same prepared input, including ABI buffer handling and excluding file I/O. The reported time is the median across the three process medians. The summary takes the median of the 13 per-document ratios, giving each document equal weight. A ratio below 1 for Blood over Rust means Blood took less time. Shared host scheduling caused variation, so small differences should be rechecked on the target device. No Apple device was measured.

To repeat the three-run summary without changing the recorded baseline, run

```sh
work=$(mktemp -d)
for i in 1 2 3; do
  node benchmark.mjs --native && cp local.json "$work/$i.json" || exit 1
done
node summarize.mjs "$work/1.json" "$work/2.json" "$work/3.json" > local.json
```
