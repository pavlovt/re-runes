// Compiled output of an earlier version must run on the runtime of this one: a library that was
// built with 1.0 is not built again when its app moves to 1.3. The names of `internal` hold that
// only as far as names go; this holds the arguments and what the helpers return. Each folder of
// test/frozen is the output of the fixtures in test/frozen/src, written by the compiler of the
// version that the folder is named after (`npm run freeze`, at a release), and never touched again.
// No plugin of these tests rewrites those folders, as none rewrites `node_modules`.
import { act, render, screen } from '@testing-library/react';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ComponentType } from 'react';
import { describe, expect, test } from 'vitest';
import { sharedImports, type Files } from '../../../src/follow';
import { transform } from '../../../src/transform';

const frozen = join(dirname(fileURLToPath(import.meta.url)), '../../frozen');
// `FREEZE=1` names the folder after the version of the package, `FREEZE=1.2.0` after that one.
const version = /^\d+\.\d+\.\d+/.test(process.env.FREEZE ?? '')
  ? process.env.FREEZE!
  : (JSON.parse(readFileSync(join(frozen, '../../package.json'), 'utf8')) as { version: string }).version;

const onDisk: Files = {
  resolve: async (specifier, folder) => {
    const file = `${folder.replaceAll('\\', '/')}/${specifier.replace(/^\.\//, '')}.ts`;
    return specifier.startsWith('./') && existsSync(file) ? file : null;
  },
  read: async (file) => readFileSync(file, 'utf8'),
  watch: () => {},
};

/** `FREEZE=1`: writes the folder of this version, once. A folder that is there is never written again. */
async function freeze(): Promise<void> {
  const to = join(frozen, version);
  if (existsSync(to)) return;
  const written: [string, string][] = [];
  for (const name of readdirSync(join(frozen, 'src')).sort()) {
    const id = join(frozen, 'src', name).replaceAll('\\', '/');
    const code = readFileSync(id, 'utf8');
    const shared = await sharedImports(onDisk, id, code);
    written.push([name, transform(code, id, { marked: shared.size > 0, shared })?.code ?? code]);
  }
  mkdirSync(to, { recursive: true });
  for (const [name, code] of written) writeFileSync(join(to, name), code.replaceAll('\r\n', '\n'));
}

if (process.env.FREEZE) await freeze();

// The folders are read when the test runs: a variable in the import keeps the type check, and the
// plugins of these tests, away from them.
const versions = readdirSync(frozen).filter((name) => /^\d/.test(name));

describe('compiled output of earlier versions, on this runtime', () => {
  test('there is a frozen folder, with every fixture', () => {
    expect(versions.length).toBeGreaterThan(0);
    for (const one of versions) expect(readdirSync(join(frozen, one)).sort()).toEqual(readdirSync(join(frozen, 'src')).sort());
  });

  test.each(versions)('%s: a component with state, a derived, an effect and a hook', async (one) => {
    const { Counter } = (await import(`../../frozen/${one}/counter.tsx`)) as { Counter: ComponentType<{ log: number[] }> };
    const log: number[] = [];
    const view = render(<Counter log={log} />);
    expect(screen.getByRole('button').textContent).toBe('0 / 0 / 0');
    await act(async () => screen.getByRole('button').click());
    expect(screen.getByRole('button').textContent).toBe('1 / 2 / 2');
    expect(log).toEqual([0, 1]);
    view.unmount();
  });

  test.each(versions)('%s: a component that shows the state and a class of a rune file', async (one) => {
    const { CartView } = (await import(`../../frozen/${one}/cart-view.tsx`)) as { CartView: ComponentType };
    const view = render(<CartView />);
    const before = view.container.textContent!;
    expect(before).toMatch(/^\d+ in the cart, opened \d+$/);
    const [size, opened] = before.match(/\d+/g)!.map(Number) as [number, number];
    await act(async () => view.container.querySelector('p')!.click());
    expect(view.container.textContent).toBe(`${size + 1} in the cart, opened ${opened + 1}`);
    view.unmount();
  });
});
