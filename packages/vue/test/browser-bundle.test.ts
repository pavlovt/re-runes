// @vitest-environment node
// The code for the server (the request guard) stays out of a browser bundle of `ReactiveMap`.
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

async function bundle(entry: string): Promise<string> {
  const result = await build({
    stdin: { contents: `export * from '${entry}';`, resolveDir: import.meta.dirname, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    treeShaking: true,
    external: ['vue', '@vue/reactivity', '@re-runes/core', '@re-runes/core/*'],
  });
  return result.outputFiles[0]!.text;
}

describe('a browser bundle of @re-runes/vue/reactivity', () => {
  it('holds no code of the request guard', async () => {
    const code = await bundle('../src/reactivity.ts');
    expect(code).toContain('ReactiveMap');
    expect(code).not.toMatch(/checkWrite|setServerRenderCheck|customRef|isReactive|COLLECTION_WRITES/);
  });
});
