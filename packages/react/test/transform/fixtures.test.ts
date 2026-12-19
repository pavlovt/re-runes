/// <reference types="vite/client" />
import { transformAsync } from '@babel/core';
import { beforeAll, describe, expect, test } from 'vitest';
import { transform } from '../../src/transform';

// Each directory holds one `input.*` file and the `output.*` expected from it.
const inputs = import.meta.glob<string>('./fixtures/*/input.*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const cases = Object.entries(inputs).map(([path, code]) => ({
  name: path.split('/')[2]!,
  path,
  code: code.replace(/\r\n/g, '\n'),
}));

async function compile(code: string, filename: string): Promise<void> {
  await transformAsync(code, {
    filename,
    babelrc: false,
    configFile: false,
    parserOpts: {
      plugins: filename.endsWith('.ts')
        ? ['typescript', 'decoratorAutoAccessors']
        : ['jsx', 'typescript', 'decoratorAutoAccessors'],
    },
    plugins: [['babel-plugin-react-compiler', { panicThreshold: 'all_errors' }]],
  });
}

// React Compiler loads on the first compile, which takes seconds on a busy disk: do it here, not in the first case.
beforeAll(() => compile('export const warm = 1;', 'warm.ts'), 60_000);

test('there are cases', () => {
  expect(cases.length).toBeGreaterThan(0);
});

describe.each(cases)('$name', ({ path, code }) => {
  // The file name decides some of the output, so it is given without the folders.
  const filename = path.split('/').pop()!.replace('input', 'case');
  const result = () => transform(code, filename)!;

  test('is rewritten as expected', async () => {
    await expect(`${result().code}\n`).toMatchFileSnapshot(path.replace('input.', 'output.'));
  });

  test('gives output that React Compiler accepts', async () => {
    await expect(compile(result().code, filename)).resolves.toBeUndefined();
  });
});

describe('files that are left alone', () => {
  test.each([
    ['no marker', `import { cart } from './cart';\nexport const A = () => <p>{cart.length}</p>;`],
    ['types only', `import type { Cart } from './cart.rune';\nexport const A = (c: Cart) => null;`],
    ['the words only in text', `export const a = 're-runes and cart.rune';`],
    ['nothing to rewrite', `import { add } from './cart.rune';\nexport const run = () => add(1);`],
  ])('%s', (_, code) => {
    expect(transform(code, 'file.tsx')).toBeNull();
  });
});
