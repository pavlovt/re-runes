// @vitest-environment node
// The request guard of a build for the server: the plugin compiles state with a check, and
// `runesServer` marks the request. A real render, with `renderToString`.
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import { runesServer } from '../src/server';
import { bump, makeLocal, read, store, visits, withEffect } from './sources/shared.rune';

const render = (setup: () => void) =>
  renderToString(createSSRApp(defineComponent({ setup: () => (setup(), () => h('p', String(visits.count))) })).use(runesServer));

const refused = /module-level state was changed while rendering on the server/;

describe('the request guard of a server build', () => {
  it('lets module state be written outside a request', () => {
    visits.count = 1;
    bump();
    store.lookup.set('a', 1);
    expect(read()).toBe(1);
  });

  it('lets a component read module state', async () => {
    expect(await render(() => void visits.count)).toBe('<p>1</p>');
  });

  it('refuses a write to a field, a nested field, an array, a Map and a ref while a request renders', async () => {
    await expect(render(() => (visits.count = 2))).rejects.toThrow(refused);
    await expect(render(() => (visits.nested.n = 2))).rejects.toThrow(refused);
    await expect(render(() => visits.list.push('x'))).rejects.toThrow(refused);
    await expect(render(() => store.lookup.set('b', 2))).rejects.toThrow(refused);
    await expect(render(() => bump())).rejects.toThrow(refused);
    await expect(render(() => delete (visits as { count?: number }).count)).rejects.toThrow(refused);
    expect(visits.count).toBe(1);
    expect(visits.list).toEqual([]);
    expect(read()).toBe(1);
  });

  it('lets a request write the state that it made itself', async () => {
    let seen = 0;
    await render(() => {
      const { local, bumpPlain } = makeLocal();
      local.count++;
      bumpPlain();
      seen = local.count;
    });
    expect(seen).toBe(1);
  });

  it('does not run an $effect while rendering', async () => {
    const log: string[] = [];
    await render(() => withEffect(log));
    expect(log).toEqual([]);
  });
});
