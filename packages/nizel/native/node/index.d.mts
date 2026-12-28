import type { useNizel, htmlToMarkdown } from '../../dist/index.js';
export * from '../../dist/index.js';
export type NativeEngine = 'rust' | 'blood';
export type NativeStats = Readonly<{ rendered: number; parsed: number; reversed: number; delegated: number }>;
export declare const stats: NativeStats;
export declare function createNativeBackend(engine?: NativeEngine): {
  engine: NativeEngine;
  stats: NativeStats;
  useNizel: typeof useNizel;
  htmlToMarkdown: typeof htmlToMarkdown;
};
