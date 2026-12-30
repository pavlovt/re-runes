// Compiled output of an earlier version must run on the runtime of this one: a library that was
// built with 1.0 is not built again when its app moves to 1.3. Each folder of test/frozen is the
// output of the fixtures in test/frozen/src, written by the compiler of the version that the folder
// is named after (`npm run freeze`, at a release), and never touched again. No plugin of these
// tests rewrites those folders, as none rewrites `node_modules`.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computed } from '@angular/core';
import { describe, expect, test } from 'vitest';

// The effects of a root run in a microtask.
const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve));
import { transform } from '../src/transform.ts';

const frozen = join(dirname(fileURLToPath(import.meta.url)), 'frozen');
// `FREEZE=1` names the folder after the version of the package, `FREEZE=1.2.0` after that one.
const version = /^\d+\.\d+\.\d+/.test(process.env.FREEZE ?? '')
  ? process.env.FREEZE!
  : (JSON.parse(readFileSync(join(frozen, '../../package.json'), 'utf8')) as { version: string }).version;

/** `FREEZE=1`: writes the folder of this version, once. A folder that is there is never written again. */
function freeze(): void {
  const to = join(frozen, version);
  if (existsSync(to)) return;
  const written = readdirSync(join(frozen, 'src'))
    .sort()
    .map((name) => {
      const id = join(frozen, 'src', name).replaceAll('\\', '/');
      const code = readFileSync(id, 'utf8');
      return [name, transform(code, id)?.code ?? code] as const;
    });
  mkdirSync(to, { recursive: true });
  for (const [name, code] of written) writeFileSync(join(to, name), code.replaceAll('\r\n', '\n'));
}

if (process.env.FREEZE) freeze();

interface Store {
  store: { count: number; total: number; items: { name: string; qty: number }[]; inc(): void; add(name: string): void; raise(name: string): void };
  Counter: new () => { n: number; double: number; inc(): number };
  watch(log: number[]): () => void;
}
// The folders are read when the test runs: a variable in the import keeps the type check, and the
// plugins of these tests, away from them.
const versions = readdirSync(frozen).filter((name) => /^\d/.test(name));

describe('compiled output of earlier versions, on this runtime', () => {
  test('there is a frozen folder, with every fixture', () => {
    expect(versions.length).toBeGreaterThan(0);
    for (const one of versions) expect(readdirSync(join(frozen, one)).sort()).toEqual(readdirSync(join(frozen, 'src')).sort());
  });

  test.each(versions)('%s: module state, a derived, a class and an effect of a root', async (one) => {
    const { store, Counter, watch } = (await import(`./frozen/${one}/store.rune.ts`)) as Store;
    const log: number[] = [];
    const stop = watch(log);
    await nextTick();
    expect(log).toEqual([0]);
    const seen = computed(() => `${store.count} ${store.total} ${store.items.length}`);
    expect(seen()).toBe('0 0 0');
    store.inc();
    store.add('a');
    store.raise('a');
    await nextTick();
    expect(seen()).toBe('1 3 1');
    expect(log.at(-1)).toBe(3);
    stop();
    store.inc();
    await nextTick();
    expect(log.at(-1)).toBe(3);

    const counter = new Counter();
    const double = computed(() => counter.double);
    expect(double()).toBe(2);
    expect(counter.inc()).toBe(1);
    expect(counter.inc()).toBe(2);
    expect(double()).toBe(6);
  });
});
