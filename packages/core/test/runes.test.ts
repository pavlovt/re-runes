// `@re-runes/core/runes`: what is left of it in a file that nothing compiled, and how a plugin takes its place.
import { describe, expect, test, vi } from 'vitest';
import { $derived, $effect, $inspect, $state, untrack } from '../src/runes';
import { ReactiveMap, resource } from '../src/runes-reactivity';
import { innerWidth } from '../src/runes-window';
import { ownImports as withParser, ownRunes, type Scripts } from '../src/vite';
import { parseScript } from '../../transform/src/index';

const scripts: Scripts = (code, file) => [{ ast: parseScript(code, 'ts', file), at: 0 }];
const ownImports = (code: string, own: string) => withParser(code, own, 'a.ts', scripts);

test('without a compiler each name says what is missing, when it is used', () => {
  const uses: [string, () => unknown][] = [
    ['$state', () => $state(1)],
    ['$state.raw', () => $state.raw(1)],
    ['$state.snapshot', () => $state.snapshot({})],
    ['$derived.by', () => $derived.by(() => 1)],
    ['$effect', () => $effect(() => {})],
    ['$effect.root', () => $effect.root(() => {})],
    ['$inspect', () => $inspect(1)],
    ['untrack', () => untrack(() => 1)],
    ['ReactiveMap', () => new ReactiveMap()],
    ['resource', () => resource(async () => 1)],
    ['innerWidth', () => innerWidth.current],
  ];
  for (const [name, use] of uses) expect(use, name).toThrow(`re-runes: ${name} of @re-runes/core/runes ran in a file that was not compiled`);
});

test('an import becomes one of the own package, and nothing else moves', () => {
  const code = [
    `import { $state } from '@re-runes/core/runes';`,
    `import type { Resource } from "@re-runes/core/runes/reactivity";`,
    `export * from '@re-runes/core/runes/reactivity/window';`,
    `const later = import('@re-runes/core/runes/reactivity');`,
    `import {`,
    `  a,`,
    `} from`,
    `  '@re-runes/core/runes';`,
    `import { effect } from '@re-runes/core';`,
    `import { b } from '@re-runes/core/runes-of-mine';`,
    `const text = '@re-runes/core/runes';`,
    `const sample = \`import { $state } from '@re-runes/core/runes'; \\\` it's\`;`,
    `// import { $state } from '@re-runes/core/runes'; it's`,
    `/* import '@re-runes/core/runes' */ import '@re-runes/core/runes';`,
  ].join('\n');
  const [out, expected] = [ownImports(code, '@re-runes/vue').split('\n'), code.split('\n')];
  for (const line of [0, 1, 2, 3, 7]) expected[line] = expected[line]!.replace('@re-runes/core/runes', '@re-runes/vue');
  expected[expected.length - 1] = out.at(-1)!;
  expect(out).toEqual(expected);
  expect(out.at(-1)).toBe(`/* import '@re-runes/core/runes' */ import '@re-runes/vue';`);
  const other = `import { $state } from '@re-runes/vue';`;
  expect(ownImports(other, '@re-runes/vue')).toBe(other);
});

test('every form that names a module is read, and what only looks like one is not', () => {
  const forms = [
    "import { a } from /* the runes */ '@re-runes/core/runes';",
    "const quote = /['\"`]/; import { b } from '@re-runes/core/runes';",
    'const text = `${await import("@re-runes/core/runes/reactivity")} from "@re-runes/core/runes"`;',
    "const c = require('@re-runes/core/runes/reactivity');",
    "vi.mock('@re-runes/core/runes/reactivity', () => ({}));",
    "let d: import('@re-runes/core/runes/reactivity').Resource<string>;",
    "import e = require('@re-runes/core/runes');",
    "export type { Resource } from '@re-runes/core/runes/reactivity';",
  ];
  const out = ownImports(forms.join('\n'), '@re-runes/vue').split('\n');
  expect(out).toEqual(forms.map((line) => line.replace('@re-runes/core/runes', '@re-runes/vue')));
  const others = "log('@re-runes/core/runes'); import(name); import '@re-runes/core/runes-of-mine';";
  expect(ownImports(others, '@re-runes/vue')).toBe(others);
  // With the name left in, no compiler would look at the file, and a bundler that can read more than
  // the parser (`export @dec class`) would build an app that fails when it runs.
  const broken = "import { a } from '@re-runes/core/runes'; export @dec class Tag {}";
  expect(() => ownImports(broken, '@re-runes/vue')).toThrow('Unexpected token');
  // Of a component, Vue's own compiler says what is wrong.
  expect(withParser(broken, '@re-runes/vue', 'A.vue', scripts)).toBe(broken);
});

describe('the Vite plugin', () => {
  const resolved = (found: Record<string, string>) =>
    vi.fn(async (source: string, importer: string) => (found[importer] ? { id: `${found[importer]}/${source}` } : null));

  test('what a compiled file does not find beside it is taken from the app', async () => {
    const plugin = ownRunes('@re-runes/vue', 'vue', scripts);
    plugin.configResolved({ root: '/app' });
    expect(plugin.transform(`import { $state } from '@re-runes/core/runes';`, '/stores/cart.rune.ts')).toEqual({
      code: `import { $state } from '@re-runes/vue';`,
      map: null,
    });
    const resolve = resolved({ '/app/index.html': '/app/node_modules' });
    const ask = (source: string, importer: string | undefined) => plugin.resolveId.call({ resolve }, source, importer, {});
    expect(await ask('@re-runes/vue/internal', '/stores/cart.rune.ts')).toEqual({ id: '/app/node_modules/@re-runes/vue/internal' });
    expect(await ask('vue', '/stores/cart.rune.ts?v=1')).toEqual({ id: '/app/node_modules/vue' });
    // Others are none of its business.
    resolve.mockClear();
    expect(await ask('vuex', '/stores/cart.rune.ts')).toBeNull();
    expect(await ask('@re-runes/vue', undefined)).toBeNull();
    expect(await ask('vue', '/x/node_modules/lib/a.js')).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  test('a file that has no import of the runes is compiled too, and finds the same', async () => {
    // `export const shop = new Shop()` in a rune file: the compiler adds an import of the package.
    const plugin = ownRunes('@re-runes/react', 'react', scripts);
    plugin.configResolved({ root: '/app' });
    expect(plugin.transform(`import { Shop } from './shop.rune';\nexport const shop = new Shop();`, '/stores/index.rune.ts')).toBeNull();
    const resolve = resolved({ '/app/index.html': '/app/node_modules' });
    expect(await plugin.resolveId.call({ resolve }, '@re-runes/react/internal', '/stores/index.rune.ts', {})).toEqual({
      id: '/app/node_modules/@re-runes/react/internal',
    });
  });

  test('what it finds beside it stays, and packages are left alone', async () => {
    const plugin = ownRunes('@re-runes/vue', 'vue', scripts);
    plugin.configResolved({ root: '/app' });
    const code = `import { $state } from '@re-runes/core/runes';`;
    expect(plugin.transform(code, '/x/node_modules/lib/a.js')).toBeNull();
    expect(plugin.transform('let a = 1;', '/stores/b.ts')).toBeNull();
    plugin.transform(code, '/stores/cart.rune.ts');
    const resolve = resolved({ '/app/index.html': '/app/node_modules', '/stores/cart.rune.ts': '/stores/node_modules' });
    expect(await plugin.resolveId.call({ resolve }, 'vue', '/stores/cart.rune.ts', {})).toEqual({ id: '/stores/node_modules/vue' });
  });

  test('the stub that Vite gives for an optional peer that is not installed counts as nothing', async () => {
    const plugin = ownRunes('@re-runes/vue', 'vue', scripts);
    plugin.configResolved({ root: '/app' });
    plugin.transform(`import { $state } from '@re-runes/core/runes';`, '/stores/cart.rune.ts');
    const stub = { id: '__vite-optional-peer-dep:vue:stores' };
    const resolve = vi.fn(async (source: string, importer: string) => (importer === '/app/index.html' ? { id: `/app/${source}` } : stub));
    expect(await plugin.resolveId.call({ resolve }, 'vue', '/stores/cart.rune.ts', {})).toEqual({ id: '/app/vue' });
    // The app has none either: Vite's own message stays.
    expect(await plugin.resolveId.call({ resolve: async (_: string, i: string) => (i === '/app/index.html' ? null : stub) }, 'vue', '/stores/cart.rune.ts', {})).toBe(stub);
  });
});
