// Bugs of the transform, found in the ports of Umami (U-n) and Docmost (D-n).
import { transformAsync } from '@babel/core';
import { transformWithOxc } from 'vite';
import { beforeAll, describe, expect, test } from 'vitest';
import { scanImports } from '../../src/follow';
import { transform } from '../../src/transform';

async function compile(code: string): Promise<void> {
  await transformAsync(code, {
    filename: 'a.tsx',
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['jsx', 'typescript'] },
    plugins: [['babel-plugin-react-compiler', { panicThreshold: 'all_errors' }]],
  });
}

// React Compiler loads on the first compile, which takes seconds on a busy disk.
beforeAll(() => compile('export const warm = 1;'), 60_000);

// U-6: a constant from a plain file was rewritten as if it could be state, because the component also imports
// a rune file. React Compiler takes the code as it was written, and refused the rewritten one.
describe('U-6: React Compiler accepts a component with state that uses an imported constant', () => {
  const imports = `import { useMemo } from 'react';\nimport { HEADER, ROLES } from './constants';\nimport { n } from './s.rune';\n`;
  const cases: [name: string, code: string][] = [
    [
      'in a case of a switch',
      'export function A({ role }) { switch (role) { case ROLES.a: return <b>{n}</b>; default: return null; } }',
    ],
    [
      'as a computed key of an object',
      'export function A({ token }) { const headers = { [HEADER]: token }; return <b title={headers.x}>{n}</b>; }',
    ],
    [
      'as a default in a destructuring',
      'export function A({ options }) { const { data = ROLES } = options; return <b title={data.a}>{n}</b>; }',
    ],
    [
      'in a useMemo whose deps do not name it',
      'export function A({ list }) { const all = useMemo(() => list.map((s) => ROLES.a + s), [list]); return <b title={all.join()}>{n}</b>; }',
    ],
  ];

  test.each(cases)('%s: as it was written', async (_, code) => {
    await expect(compile(imports + code)).resolves.toBeUndefined();
  });

  /** As a bundler does it, with these files beside the component. */
  async function rewritten(code: string, files: Record<string, string>) {
    const scan = await scanImports(
      {
        resolve: async (specifier) => (specifier in files ? specifier.replace('./', '/app/') + '.ts' : null),
        read: async (file) => files[file.replace('/app/', './').replace(/\.ts$/, '')]!,
        watch: () => {},
      },
      '/app/a.tsx',
      code,
    );
    return transform(code, 'a.tsx', { marked: scan.shared.size > 0, ...scan })!.code;
  }
  const constants = "export const HEADER = 'x';\nexport const ROLES = { a: 'a' } as const;";

  test.each(cases)('%s: rewritten', async (_, code) => {
    const out = await rewritten(imports + code, { './constants': constants });
    expect(out).toContain('useModuleRune($$scope, n)');
    await expect(compile(out)).resolves.toBeUndefined();
  });

  test('also when the file of the constant leads to state itself', async () => {
    const file = `export { n } from './s.rune';\n${constants}`;
    const out = await rewritten(imports + cases[0]![1], { './constants': file });
    expect(out).not.toContain('_ROLES');
    await expect(compile(out)).resolves.toBeUndefined();
  });

  test('what may be state is still read through a hook', async () => {
    const file = "import { make } from './make';\nexport const HEADER = make();\nexport const ROLES = { a: null };";
    const code = 'export function A() { return <b title={HEADER.x}>{ROLES.a}{n}</b>; }';
    const out = await rewritten(imports + code, { './constants': file });
    expect(out).toContain('useModuleRune($$scope, HEADER, ["x"])');
    expect(out).toContain('useModuleRune($$scope, ROLES, ["a"])');
  });
});

// D-11: the parameter with a default becomes `$$arg1` with no `?`, after one that is optional: "A required
// parameter cannot follow an optional parameter", and the whole file does not load.
describe('D-11: an optional parameter before one with a default', () => {
  const code = `import { n } from './s.rune';\nexport function useOr(first?: number, second = 5) { return n || (first ?? second); }\n`;

  test('is TypeScript as it was written', async () => {
    await expect(transformWithOxc(code, 'a.ts')).resolves.toBeDefined();
  });

  test('is still TypeScript when it is rewritten', async () => {
    await expect(transformWithOxc(transform(code, 'a.ts')!.code, 'a.ts')).resolves.toBeDefined();
  });
});
