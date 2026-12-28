# Nizel native

Use Rust for the native engine. Blood is a separate experiment and requires both a build flag and explicit engine selection. The registry package, existing apps and Wasm entry points keep their current behavior.

| Consumer | Rust | Experimental Blood |
| --- | --- | --- |
| C ABI | HTML, binary AST and reverse | Default HTML |
| Node-API | Nizel processors, JS plugin callbacks, reverse | Default HTML only |
| NizelKit on Linux | HTML and reverse | Default HTML when linked |
| NizelKit on Apple | Rust XCFramework | Excluded from Apple distribution |

The core accepts up to 1 MiB of prepared UTF-8 per call. Only the Node adapter handles Nizel frontmatter, templates and JavaScript plugins. Nesting is limited by depth, not by the caller’s stack. Up to 128 levels convert on the calling thread. Deeper documents use a temporary thread with a 64 MiB stack, up to 4,096 levels. Beyond that the C ABI returns NIZEL_TOO_DEEP, NizelKit throws `tooDeeplyNested` and the Node adapter throws a RangeError. The limits apply to HTML, AST and reverse conversion with Rust. A native HTML fragment alone does not implement Lezin’s editable preview or its plugin stack.

## Swift and Lezin

On a Mac with Xcode and Rust installed, run from the repository root

```sh
bash packages/nizel/native/test-swift.sh
```

This builds local Rust archives, assembles the XCFramework and tests the Swift package. Add **packages/nizel/native/swift** as a local package to the Xcode project and link the NizelKit product. Alternatively, extract the CI artifact's NizelKit.zip and add the extracted NizelKit directory as a local package. The declared minima are macOS 14 and iOS 17. The framework includes macOS on Intel and Apple silicon, iOS on ARM64 and the iOS Simulator on both architectures.

```swift
import NizelKit

let engine = Nizel()
let html = try engine.html("# Niżel")
let markdown = try engine.markdown("<p>Hello <strong>world</strong></p>")
```

Start with a read-only, prepared document. Run large conversions off the UI thread. Preserve Lezin’s existing image resolution, CSS, sanitation, editor behavior and plugin settings. Compare both paths in the app before enabling any switch. The current Apple build excludes Blood so it can retain Lezin's deployment targets.

On Linux, the same test script links Swift to the local Rust library. For the experimental build, follow the Blood setup below and run `bash packages/nizel/native/test-swift.sh --features experimental-blood`. Only `Nizel(engine: .experimentalBlood)` selects Blood. Check `isAvailable` before using it. Unsupported operations throw.

## Node and Girk

From the repository root, use Node 24, a C compiler and a current Rust toolchain. If node_api.h is outside the standard Node installation, set NODE_INCLUDE to the directory containing it.

```sh
npm ci
npx --no-install tsc -p packages/nizel/tsconfig.json
npm run pack:native --workspace nizel
npm run test:native --workspace nizel
```

Install the printed .tgz with npm in a compatible app. The private archive targets the build host's OS, architecture and Linux libc family. Build on each deployment platform. The archive includes the JS processor and a Node-API addon. It omits Wasm binaries and the Wasm entry points. The regular npm distribution stays unchanged.

```js
import { useNizel, stats } from 'nizel/native';

const processor = useNizel();
console.log(await processor.html('# Hello'));
console.log((await processor('Hello **world**')).ast);
console.log(stats);
```

Direct HTML uses Rust where possible. Processor, AST and plugin calls decode the native AST into Nizel nodes, then run the existing JavaScript hooks and renderers. Native errors are surfaced. Rust delegates host-only cases such as lone surrogates, oversize input and reverse plugins to JavaScript. The adapter counts rendered, parsed, reversed and delegated calls separately. The experimental backend rejects unsupported conversions instead of substituting an engine.

For Girk, use the explicit **--as-default** archive. Its root ESM import of nizel selects Rust, so both Girk packages can try the same native parser without source changes. Keep a disposable checkout for the comparison. The package name and version match the source tree. Install the exact tarball and do not commit the local path.

```sh
npm run pack:native --workspace nizel -- --as-default
# Set GIRK to a disposable Girk checkout and ARCHIVE to the absolute path printed above.
(cd "$GIRK" && npm ci && npm install --no-save "$ARCHIVE")
(cd "$GIRK/packages/girk" && ../../node_modules/.bin/vitest run src/libs/markdown.test.ts)
(cd "$GIRK/packages/girk-sdk" && ../../node_modules/.bin/vitest run src/libs/markdown.test.ts)
node packages/nizel/native/node/check-girk.mjs "$GIRK"
```

The comparison temporarily creates a second copy of each Girk Markdown processor using stock JS from the same package version. Both run the same plugins. The check compares complete results for the feature documents, requires native parse counters, then alternates nine warm batches per engine. Run npm ci in the Girk checkout to restore its locked installation.

## C and experimental builds

The [C header](swift/Sources/CNizel/include/nizel_native.h) defines the versioned ABI. A successful call returns an independently owned buffer. Copy its exact byte length and call nizel_release_v1 once. Never decode an AST as UTF-8. Its internal format belongs to the corresponding Node adapter revision.

```sh
cargo test --locked --manifest-path packages/nizel/native/Cargo.toml
cargo build --release --locked --manifest-path packages/nizel/native/Cargo.toml
```

The optional dual build requires [Blood 0.0.25 and LLVM 23](../../../apps/benchmarks/experiments/nizel-blood/README.md). After the Node preparation above, run

```sh
bash apps/benchmarks/experiments/nizel-blood/build.sh --static-only
export NIZEL_BLOOD_DIR="$PWD/apps/benchmarks/experiments/nizel-blood/.blood/native"
cargo test --locked --manifest-path packages/nizel/native/Cargo.toml --features experimental-blood
npm run pack:native --workspace nizel -- --blood
TEST_BLOOD=1 npm run test:native --workspace nizel
```

The dual archive still uses Rust for nizel/native. To try Blood, import createNativeBackend from nizel/native and call `createNativeBackend('blood').useNizel().html(source)`. Use trusted test documents. Full plugin, AST and reverse parity remains open for Blood.

## Girk comparison

Tested [Girk revision 66fa6a9](https://github.com/silvandiepen/girk/commit/66fa6a997c96a5f84434af10dde05c70a3e3468e) with the Rust-default archive on Linux x64 and Node 24.24.0. Girk and its SDK each passed their seven Markdown tests. Each produced identical HTML and metadata on all 15 feature documents against the stock JavaScript processor from the same Nizel revision. The counters recorded 150 native parses and no delegated calls per process, covering validation and nine timed passes.

| Package | JS batch medians, ms | Rust batch medians, ms |
| --- | --- | --- |
| Girk | 24.82, 44.40, 35.79 | 23.22, 43.52, 30.33 |
| Girk SDK | 52.32, 69.12, 60.09 | 48.79, 70.70, 50.73 |

The median of the three paired time ratios puts Rust about 6.5% ahead for Girk and 6.8% for the SDK. These times cover warm Markdown processing including plugin execution. They exclude installation, process startup, template rendering of the rest of the site and filesystem writes. One SDK run was slower. Keep the package opt-in until real site builds justify switching.
