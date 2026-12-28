// @vitest-environment node
// Each kind of module state, made at the top level of a module, and a write to it while a request
// renders (refused), outside a render (allowed), and by the body of the module itself (allowed).
// The module is loaded in two ways: before any request, and for the first time while a request
// renders (a lazy route; a `require` in `setup`, which Vue runs with the instance set). Vue's own
// `import()` cannot show the second one, as the body of the module runs after `setup` has returned,
// so `loading` says that a request renders for as long as the import takes, as Vue's instance would.
import { createSSRApp, defineComponent, getCurrentInstance, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());

const refused = /module-level state was changed while rendering on the server/;

const KINDS = [
  'let $state',
  '$state object',
  '$state object, nested',
  '$state array: an item',
  '$state array: push',
  'a Map in $state: set',
  'a Map in $state: an item from get',
  'class instance with a rune field',
  'ReactiveMap: set',
  'ReactiveMap: an item from get',
  'ReactiveMap: an item from values()',
  'ReactiveSet: add',
  'ReactiveSet: an item from for...of',
  'resource: set',
];

/** A fresh copy of the packages, and the module of the matrix loaded as asked. */
async function load(whileARequestRenders: boolean) {
  const core = await import('@re-runes/core');
  await import('@re-runes/vue/internal/guarded');
  let loading = false;
  core.setServerRenderCheck(() => loading || getCurrentInstance() !== null);
  loading = whileARequestRenders;
  const matrix = await import('./sources/matrix.rune');
  loading = false;
  const { log } = await import('./sources/matrix-log');
  return { ...matrix, log };
}

/**
 * Runs `setup` in a render and says what it did. The error is caught in `setup`: in development Vue
 * leaves the instance set when `setup` throws, so the next test would think that a request still renders.
 */
async function render(setup: () => void): Promise<'allowed' | 'refused' | Error> {
  let result: 'allowed' | 'refused' | Error = 'allowed';
  await renderToString(
    createSSRApp(
      defineComponent({
        setup() {
          try {
            setup();
          } catch (error) {
            result = refused.test((error as Error).message) ? 'refused' : (error as Error);
          }
          return () => h('p', 'page');
        },
      }),
    ),
  );
  return result;
}

describe.each([
  ['made before any request', false],
  ['made while the first request renders', true],
])('module state %s', (_, whileARequestRenders) => {
  it('has a write for each kind', async () => {
    const { writes } = await load(whileARequestRenders);
    expect(Object.keys(writes)).toEqual(KINDS);
  });

  it('lets the body of the module write its own state', async () => {
    const { log } = await load(whileARequestRenders);
    expect(log).toEqual(KINDS.map((kind) => `body: ${kind}: allowed`));
  });

  it.each(KINDS)('refuses a write by a later render: %s', async (kind) => {
    const { writes } = await load(whileARequestRenders);
    expect(await render(() => writes[kind]!())).toBe('refused');
  });

  it.each(KINDS)('allows a write outside a render: %s', async (kind) => {
    const { writes } = await load(whileARequestRenders);
    expect(() => writes[kind]!()).not.toThrow();
  });

  it('lets a render read all of it, and a $derived follows a write outside a render', async () => {
    const { writes, readDoubled, readers } = await load(whileARequestRenders);
    let seen: unknown[] = [];
    await render(() => (seen = [readDoubled(), readers.count(), readers.map(), readers.set(), readers.cart(), readers.data()]));
    expect(seen.slice(0, 5)).toEqual([2, 1, 2, 2, 1]);
    writes['let $state']!();
    expect(readDoubled()).toBe(4);
  });

  it('lets a request write the state that it made itself', async () => {
    const { ReactiveMap, ReactiveSet } = await import('@re-runes/vue/reactivity');
    await load(whileARequestRenders);
    let seen = 0;
    await render(() => {
      const map = new ReactiveMap<string, { n: number }>([['a', { n: 0 }]]);
      const set = new ReactiveSet<{ n: number }>([{ n: 0 }]);
      map.set('b', { n: 1 });
      map.get('a')!.n++;
      for (const item of set) item.n++;
      seen = map.get('a')!.n + [...set][0]!.n;
    });
    expect(seen).toBe(2);
  });
});

describe('the body of a module that first loads while a request renders', () => {
  it('may write the state of start-up, which a render may not', async () => {
    const core = await import('@re-runes/core');
    await import('@re-runes/vue/internal/guarded');
    let loading = false;
    core.setServerRenderCheck(() => loading || getCurrentInstance() !== null);
    const { startup, startupMap } = await import('./sources/matrix-startup.rune');
    loading = true;
    await import('./sources/matrix-lazy.rune');
    loading = false;
    const { log } = await import('./sources/matrix-log');
    expect(log).toEqual(['body: start-up state: allowed', 'body: start-up ReactiveMap: allowed', 'body: own state: allowed']);
    expect(startup.n).toBe(1);
    expect(startupMap.get('a')).toBe(1);
    expect(await render(() => startup.n++)).toBe('refused');
    expect(await render(() => startupMap.set('b', 1))).toBe('refused');
  });
});
