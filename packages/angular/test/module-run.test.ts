// The compiled body of a file, run against the core: is the code that runs module code (`inModule()`)?
// The top-level `await` and `for await` are marked so that the time spent waiting is not, and the
// rest of the body is again, however the wait or the loop ends.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inModule } from '@re-runes/core';
import { transform } from '../src/transform.ts';

declare global {
  // eslint-disable-next-line no-var
  var __seen: string[];
}

// Inside the root of the project, where the module graph of the test runner can load it from.
const dir = `${import.meta.dirname}/.module-run/`;
let n = 0;

/** Compiles and runs a module body; what it logged with `at(label)`, then what the load threw. */
async function run(body: string): Promise<string[]> {
  const code = `import { $state } from '@re-runes/angular';\nimport { inModule } from '@re-runes/core';\nconst at = (l: string) => globalThis.__seen.push(l + '=' + inModule());\nconst tick = () => new Promise((r) => setTimeout(r, 1));\nasync function* gen() { yield 1; yield 2; }\nasync function* bad(): AsyncGenerator<number> { throw new Error('x'); }\nexport const s0 = $state({});\n${body}`;
  const file = `${dir}body${n++}.ts`;
  writeFileSync(file, transform(code, file)!.code);
  globalThis.__seen = [];
  try {
    await import(/* @vite-ignore */ file);
  } catch (error) {
    globalThis.__seen.push(`threw ${(error as Error).message}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  return globalThis.__seen;
}

beforeAll(() => {
  mkdirSync(dir, { recursive: true });
  expect(inModule()).toBe(false);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('after a top-level await', () => {
  it('the body is module code again', async () => {
    expect(await run(`at('before'); await tick(); at('after');`)).toEqual(['before=true', 'after=true']);
  });

  it('also when the await rejects and the body catches it', async () => {
    expect(await run(`try { await Promise.reject(new Error('no')); } catch { at('in catch'); } at('after');`)).toEqual(['in catch=true', 'after=true']);
  });

  it('a rejection that is not caught fails the load, and the run is over after it', async () => {
    const seen = await run(`const v = await Promise.reject(new Error('no')); at('never');`);
    expect(seen).toEqual(['threw no']);
    expect(inModule()).toBe(false);
  });

  it('not while it waits: the code that runs in between is not module code', async () => {
    const seen = await run(`globalThis.__other = () => at('other'); setTimeout(() => globalThis.__other(), 0); await tick(); at('after');`);
    expect(seen).toEqual(['other=false', 'after=true']);
  });

  it('a value from a thenable', async () => {
    expect(await run(`const v = await { then: (r: (v: number) => void) => r(5) }; at('v' + v);`)).toEqual(['v5=true']);
  });
});

describe('for await', () => {
  it('breaks and continues in its own body', async () => {
    expect(await run(`for await (const b of gen()) { at('body'); break; } at('after');`)).toEqual(['body=true', 'after=true']);
    expect(await run(`for await (const b of gen()) { at('body' + b); continue; } at('after');`)).toEqual(['body1=true', 'body2=true', 'after=true']);
  });

  it('goes on after a break outer, and after a continue outer', async () => {
    expect(await run(`outer: for (const a of [1, 2]) { for await (const b of gen()) { break outer; } } at('after');`)).toEqual(['after=true']);
    expect(await run(`outer: for (const a of [1, 2]) { at('turn' + a); for await (const b of gen()) { continue outer; } } at('after');`)).toEqual(['turn1=true', 'turn2=true', 'after=true']);
  });

  it('goes on after a throw from its body that is caught, and after an iterator that rejects', async () => {
    expect(await run(`try { for await (const b of gen()) { throw 1; } } catch { at('catch'); } at('after');`)).toEqual(['catch=true', 'after=true']);
    expect(await run(`try { for await (const b of bad()) { at('body'); } } catch { at('catch'); } at('after');`)).toEqual(['catch=true', 'after=true']);
  });
});

describe('what the guard does not reach', () => {
  it('an async helper: its sync part is module code, what follows its own await is not', async () => {
    const seen = await run(`async function load() { at('helper sync'); await tick(); at('helper after its await'); return 1; }\nexport const v = await load();\nat('body after');`);
    expect(seen).toEqual(['helper sync=true', 'helper after its await=false', 'body after=true']);
  });
});
