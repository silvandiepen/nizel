// Keep the same Latin transliterations as the workspace's @sil/case.
import { normalize } from '@sil/case';
import { writeFileSync } from 'node:fs';

const letters = new Map();
for (const [first, last] of [[0xa0, 0x24f], [0x1e00, 0x1eff]]) {
  for (let cp = first; cp <= last; cp++) {
    const letter = normalize(String.fromCodePoint(cp));
    if (!/^[a-z]$/i.test(letter)) continue;
    const bytes = Buffer.from(String.fromCodePoint(cp));
    const key = bytes.readUIntBE(0, bytes.length);
    if (!letters.has(letter)) letters.set(letter, []);
    letters.get(letter).push(key);
  }
}
const cases = [...letters].map(([letter, keys]) =>
  '        ' + keys.map(k => k + 'u64').join(' | ') + " => '" + letter + "',"
);
writeFileSync(new URL('engine/latin.blood', import.meta.url), [
  'namespace nizel', '', 'priv fn latin(key: u64) -> u8 {', '    match key {',
  ...cases, '        _ => 32u8,', '    }', '}', '',
].join('\n'));
