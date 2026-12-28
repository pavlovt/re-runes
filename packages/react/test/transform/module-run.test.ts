// SEC-1 end to end: the compiled body of a `.rune` module, first evaluated while a request renders,
// makes state that is shared; a write in a later render is refused, and the body itself may write.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { transform } from '../../src/transform';

beforeEach(() => vi.resetModules());

// Inside the root of the project, where the module graph of the test runner can load it from.
// A folder of its own: the run without semicolons is this file again, at the same time.
const dir = `${mkdtempSync(`${import.meta.dirname}/.module-run-`)}/`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let n = 0;
const MESSAGE = 'while rendering on the server';

/** A fresh core, with a server check that says what `request.on` says, and a compiled `.rune` module. */
async function setup(source: string) {
  const core = await import('@re-runes/core');
  // The runtime sets its own server check when it is first imported: import it first, then set ours.
  await import('@re-runes/react/internal');
  const request = { on: false };
  core.setServerRenderCheck(() => request.on);
  // State of start-up, made outside any request.
  const startup = core.proxy({ n: 0 });
  (globalThis as unknown as { __startup: unknown }).__startup = startup;
  const file = `${dir}module${n++}.rune.ts`;
  writeFileSync(file, transform(source, file)!.code);
  return { core, request, startup, load: () => import(/* @vite-ignore */ file) };
}

describe('a .rune module that is first evaluated while a request renders', () => {
  test('its state is shared: a write in a later render is refused, the body may write', async () => {
    const { request, startup, load } = await setup(`import { $state } from '@re-runes/react';
export const cart = $state({ items: 0 });
export const counter = $state({ count: 0 });
cart.items = 1;
(globalThis as unknown as { __startup: { n: number } }).__startup.n = 5;
export const bump = () => { counter.count++; };`);
    request.on = true;
    const module = await load();
    expect(module.cart.items).toBe(1);
    // The render of the request that loaded the module, and a later one.
    expect(() => (module.cart.items = 2)).toThrow(MESSAGE);
    expect(() => module.bump()).toThrow(MESSAGE);
    expect(() => (startup.n = 6)).toThrow(MESSAGE);
    request.on = false;
    expect(() => (module.cart.items = 3)).not.toThrow();
    expect(() => module.bump()).not.toThrow();
  });

  test('with a top-level await that rejects and is caught: the state made after it is shared too', async () => {
    const { request, load } = await setup(`import { $state } from '@re-runes/react';
let config = { n: 1 };
try {
  config = await Promise.reject(new Error('no'));
} catch {
  config = { n: 2 };
}
export const store = $state({ config });
store.config = { n: 3 };`);
    request.on = true;
    const module = await load();
    expect(module.store.config.n).toBe(3);
    expect(() => (module.store.config = { n: 4 })).toThrow(MESSAGE);
  });
});

describe('the rest of the body is module code, however a for await ends', () => {
  const run = async (body: string) => {
    const { core, load } = await setup(`import { $state } from '@re-runes/react';
const seen: string[] = ((globalThis as any).__seen = []);
const at = (label: string) => seen.push(label + '=' + (globalThis as any).__inModule());
async function* gen() { yield 1; yield 2; }
async function* bad(): AsyncGenerator<number> { throw new Error('x'); }
export const s = $state({ n: 0 });
${body}`);
    (globalThis as unknown as { __inModule: () => boolean }).__inModule = core.inModule;
    await load();
    return (globalThis as unknown as { __seen: string[] }).__seen;
  };

  test('after a break outer, a caught throw, and an iterator that rejects', async () => {
    expect(await run(`outer: for (const a of [1, 2]) { for await (const b of gen()) { break outer; } } at('after');`)).toEqual(['after=true']);
    expect(await run(`try { for await (const b of gen()) { throw 1; } } catch { at('catch'); } at('after');`)).toEqual(['catch=true', 'after=true']);
    expect(await run(`try { for await (const b of bad()) { at('body'); } } catch { at('catch'); } at('after');`)).toEqual(['catch=true', 'after=true']);
  });
});

describe('what cannot be marked is refused', () => {
  const refused = (body: string) => () => transform(`import { $state } from '@re-runes/react';\nexport const s = $state({});\n${body}`, 'x.rune.ts');

  test('an await in a computed method key, and an await using', () => {
    expect(refused(`class A { [await k]() {} }`)).toThrow(/computed key.*before the class or the object/);
    expect(refused(`const o = { [await k]() {} };`)).toThrow(/computed key/);
    expect(refused(`{ await using r = f(); use(r); }`)).toThrow(/await using/);
    expect(refused(`async function f() { await using r = g(); const o = { [await k]() {} }; }`)).not.toThrow();
  });
});
