// A *.rune file can be evaluated for the first time while a component renders: a
// bundler loads a client module when React resolves a reference to it, which is
// what Next.js does on the server. Its body must still run as module code, not as
// part of that render, where state is read through frozen views.
import ts from 'typescript';
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import * as internal from '@re-runes/react/internal';
import { isRendering } from '../../src/react/render';
import { transform } from '../../src/transform';

const STORE = `
import { $state } from '@re-runes/react';
import { probe } from 'probe';

export const duringModule = probe();

export class TodoList {
  items = $state<string[]>([]);
  constructor(texts: string[]) {
    for (const text of texts) this.add(text);
  }
  add(text: string) {
    this.items.push(text);
  }
  get count() {
    return this.items.length;
  }
}

export const list = new TodoList(['write', 'test']);
`;

/** Evaluates the store as a module, as the bundler's runtime does, right now. */
function load(): { duringModule: boolean; list: { count: number } } {
  const out = transform(STORE, 'list.rune.ts')!.code;
  const js = ts.transpileModule(out, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, useDefineForClassFields: true },
  }).outputText;
  const modules: Record<string, unknown> = {
    '@re-runes/react/internal': internal,
    probe: { probe: () => isRendering() },
  };
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', js)(
    (id: string) => {
      if (!(id in modules)) throw new Error(`unexpected import of ${id}`);
      return modules[id];
    },
    module,
    module.exports,
  );
  return module.exports;
}

test('a store first evaluated while the server renders works', () => {
  let seen: boolean | undefined;
  function Page() {
    const store = load();
    seen = store.duringModule;
    return <p>{store.list.count}</p>;
  }
  expect(renderToString(<Page />)).toContain('2');
  expect(seen).toBe(false);
});

test('a store first evaluated while the client renders works', () => {
  let seen: boolean | undefined;
  function Page() {
    const store = load();
    seen = store.duringModule;
    return <p data-testid="n">{store.list.count}</p>;
  }
  render(<Page />);
  expect(screen.getByTestId('n').textContent).toBe('2');
  expect(seen).toBe(false);
});

test('the component is rendering again once the module has run', () => {
  let after: boolean | undefined;
  function Page() {
    load();
    after = isRendering();
    return null;
  }
  renderToString(<Page />);
  expect(after).toBe(true);
});
