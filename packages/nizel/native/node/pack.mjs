// Local, platform-specific distribution. Keep the registry build portable.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
process.chdir(root);
const asDefault = process.argv.includes('--as-default');
const blood = process.argv.includes('--blood');
const platform = process.platform + '-' + process.arch;
const target = resolve('native/target');
execFileSync('bash', ['native/node/build.sh', ...(blood ? ['--blood'] : [])], { stdio: 'inherit' });
const stage = mkdtempSync(join(target, 'stage-'));
try {
  const pkg = JSON.parse(readFileSync('package.json'));
  const entry = { types: './native/node/index.d.mts', import: './native/node/index.mjs' };
  pkg.exports['./native'] = entry;
  if (asDefault) pkg.exports['.'] = entry;
  // This local distribution intentionally contains no WebAssembly.
  delete pkg.exports['./wasm'];
  delete pkg.exports['./browser/wasm'];
  pkg.private = true;
  pkg.cpu = [process.arch];
  pkg.os = [process.platform];
  delete pkg.publishConfig;
  delete pkg.devDependencies;
  delete pkg.scripts;
  delete pkg.files;
  if (platform.startsWith('linux-')) pkg.libc = [process.report.getReport().header.glibcVersionRuntime ? 'glibc' : 'musl'];
  for (const file of ['dist', 'cli', 'README.md', 'native/node/index.mjs', 'native/node/index.d.mts']) {
    cpSync(file, join(stage, file), { recursive: true, filter(path) {
      const name = relative(root, path).split('/').join('/');
      return !/^dist\/(browser-)?wasm\./.test(name) &&
        (!name.startsWith('dist/wasm/') || name === 'dist/wasm/ast-codec.js');
    } });
  }
  // Copy only the binary for this host, excluding Cargo intermediates.
  mkdirSync(join(stage, 'native/target'), { recursive: true });
  cpSync(join(target, platform + '.node'), join(stage, 'native/target', platform + '.node'));
  writeFileSync(join(stage, 'package.json'), JSON.stringify(pkg, null, 2));
  const [packed] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--workspaces=false'], { cwd: stage }));
  if (!packed.files.some(f => f.path === 'native/target/' + platform + '.node')) throw Error('Missing native binary');
  if (packed.files.some(f => f.path.endsWith('.wasm') || f.path.endsWith('engine-bytes.js'))) {
    throw Error('Unexpected Wasm asset in native archive');
  }
  const dest = join(target, 'nizel-' + platform + (blood ? '-dual' : '-rust') + (asDefault ? '-default' : '') + '.tgz');
  renameSync(join(stage, packed.filename), dest);
  console.log(dest);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
