import { createApp, createSSRApp, defineComponent, h, nextTick, Suspense } from 'vue';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { isHydrating } from '@re-runes/core';
import { MediaQuery, ReactiveDate, ReactiveURL } from '../src/reactivity.ts';
import reRunes from '../src/vite.ts';
import { createContextStore, hydration } from '../src/index.ts';
import { createSubscriber } from '../src/reactivity.ts';

type Hook = (this: { error: (e: unknown) => never }, code: string, id: string) => unknown;
const plugin = reRunes().find(({ name }) => name === 're-runes:vue') as unknown as { enforce: string; transform: unknown };
const run = (code: string, id: string) => {
  const error = vi.fn((e: unknown): never => {
    throw Object.assign(new Error('stopped'), { detail: e });
  });
  try {
    return { result: (plugin.transform as unknown as Hook).call({ error }, code, id), error };
  } catch (e) {
    return { thrown: e as { detail?: any }, error };
  }
};

describe('the Vite plugin', () => {
  it('runs before the Vue plugin', () => {
    expect(plugin.enforce).toBe('pre');
  });

  it('skips files that do not import the package, node_modules and virtual files', () => {
    expect(run('let a = 1;', '/src/a.ts').result).toBeNull();
    expect(run(`import '@re-runes/vue'`, '/node_modules/x/a.js').result).toBeNull();
    expect(run(`import '@re-runes/vue'`, '\0virtual.js').result).toBeNull();
    expect(run(`import '@re-runes/vue'`, '/src/a.css').result).toBeNull();
  });

  it('transforms a script and the <script setup> of a component', () => {
    const script = run(`import { $state } from '@re-runes/vue';\nexport const o = $state({});`, '/src/a.rune.ts').result as { code: string };
    expect(script.code).toContain('$$reactive');
    const sfc = `<script setup lang="ts">\nimport { $state } from '@re-runes/vue';\nlet a = $state(1);\n</script>\n<template>{{ a }}</template>\n`;
    const out = run(sfc, '/src/A.vue').result as { code: string };
    expect(out.code).toContain('$$ref(1)');
    expect(out.code).toContain('<template>{{ a }}</template>');
  });

  it('refuses runes in the plain <script> of a component that also has <script setup>', () => {
    const sfc = `<script lang="ts">\nimport { $state } from '@re-runes/vue';\nexport const shared = $state({ n: 1 });\n</script>\n<script setup lang="ts">\nconst a = 1;\n</script>\n<template>{{ a }}</template>\n`;
    const { thrown, error } = run(sfc, '/src/A.vue');
    expect(thrown).toBeDefined();
    expect(error.mock.calls[0]![0]).toMatchObject({ message: expect.stringMatching(/<script setup>/), loc: { file: '/src/A.vue', line: 2 } });
    // A plain <script> without runes is fine.
    const ok = `<script lang="ts">\nexport const plain = 1;\n</script>\n<script setup lang="ts">\nimport { $state } from '@re-runes/vue';\nlet a = $state(1);\n</script>\n<template>{{ a }}</template>\n`;
    expect((run(ok, '/src/B.vue').result as { code: string }).code).toContain('$ref(1)');
  });

  it('takes a plain <script> that only mentions a rune', () => {
    const sfc = `<script lang="ts">\nimport { untrack } from '@re-runes/vue';\n// Not a $state: nothing follows it.\nexport const plain = untrack(() => 1);\n</script>\n<script setup lang="ts">\nimport { $state } from '@re-runes/vue';\nlet a = $state(1);\n</script>\n<template>{{ a }}</template>\n`;
    const { result, thrown } = run(sfc, '/src/A.vue');
    expect(thrown).toBeUndefined();
    expect((result as { code: string }).code).toContain('$$ref(1)');
    // A rune under another name is still a rune.
    const renamed = sfc.replace('import { untrack }', 'import { $state as make, untrack }').replace('untrack(() => 1)', 'make(1)');
    expect(run(renamed, '/src/A.vue').error.mock.calls[0]![0]).toMatchObject({ message: expect.stringMatching(/<script setup>/) });
  });

  it('reads a plain <script> as Vue does, and leaves a mistake in it for Vue to report', () => {
    const sfc = (plain: string) => `<script lang="ts">\n${plain}\n</script>\n<script setup lang="ts">\nimport { $state } from '@re-runes/vue';\nlet a = $state(1);\n</script>\n<template>{{ a }}</template>\n`;
    const decorated = sfc(`import { untrack } from '@re-runes/vue';\nconst dec = (c: any) => c;\n@dec class M {}`);
    expect(run(decorated, '/src/A.vue').thrown).toBeUndefined();
    const broken = sfc(`import { untrack } from '@re-runes/vue';\nconst = ;`);
    expect(run(broken, '/src/B.vue').thrown).toBeUndefined();
    const namespace = sfc(`import * as R from '@re-runes/vue';\nexport const shared = R.$state(1);`);
    expect(run(namespace, '/src/C.vue').error.mock.calls[0]![0]).toMatchObject({ message: expect.stringMatching(/<script setup>/) });
  });

  it('reports a mistake with its place', () => {
    const { thrown, error } = run(`import { $state } from '@re-runes/vue';\n\nlet { a } = $state({});`, '/src/a.ts');
    expect(error).toHaveBeenCalledOnce();
    expect(thrown!.detail.loc).toMatchObject({ file: '/src/a.ts', line: 3 });
    expect(thrown!.detail.frame).toContain('let { a }');
  });
});

describe('the runes without the plugin', () => {
  it('say how to fix it', async () => {
    const { $state } = await import('../src/index.ts');
    expect(() => $state(1)).toThrow(/without being compiled/);
  });
});

describe('createContextStore', () => {
  it('gives each provider its own store', () => {
    const [provide, use] = createContextStore((n: number) => ({ n }));
    const Child = defineComponent({ setup: () => () => h('i', use().n) });
    const Root = (n: number) => defineComponent({ setup() { provide(n); return () => h(Child); } });
    expect(mount(Root(1)).text()).toBe('1');
    expect(mount(Root(2)).text()).toBe('2');
  });

  it('says where the provider is missing', () => {
    const [, use] = createContextStore((n: number) => ({ n }));
    const Lone = defineComponent({ setup: () => () => h('i', use().n) });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => mount(Lone)).toThrow(/provideStore/);
    warn.mockRestore();
  });
});

describe('the reactive built-ins', () => {
  // Libraries compare constructors to tell what kind of value they have.
  it('give their own class as the constructor', () => {
    expect(new ReactiveDate().constructor).toBe(ReactiveDate);
    expect(new ReactiveDate(2024, 0).getFullYear()).toBe(2024);
    expect(new ReactiveURL('https://example.com').constructor).toBe(ReactiveURL);
  });
});

describe('hydration', () => {
  it('is on while the app mounts and off after', async () => {
    const seen: boolean[] = [];
    const app = createSSRApp({ setup: () => () => (seen.push(isHydrating()), h('div')) });
    app.use(hydration);
    const el = document.createElement('div');
    app.mount(el);
    expect(seen[0]).toBe(true);
    await nextTick();
    await Promise.resolve();
    expect(isHydrating()).toBe(false);
  });

  // A component with an async `setup` under <Suspense> hydrates after `mount()` has returned.
  const lateComponent = () => {
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const Late = defineComponent({
      async setup() {
        await new Promise((resolve) => setTimeout(resolve, 20));
        const wide = new MediaQuery('(min-width: 1px)');
        return () => h('p', String(wide.current));
      },
    });
    return defineComponent({ render: () => h(Suspense, null, { default: () => h(Late) }) });
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

  it('gives what the server gave to a component that hydrates later, under <Suspense>, and then the real value', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = document.createElement('div');
    el.innerHTML = '<p>false</p>';
    const app = createSSRApp(lateComponent()).use(hydration);
    app.mount(el);
    await settle();
    await nextTick();
    expect(el.textContent).toBe('true');
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('mismatch'))).toEqual([]);
    app.unmount();
    warn.mockRestore();
  });

  it('gives the real value at once to a component that is not hydrated', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = document.createElement('div');
    const app = createApp(lateComponent()).use(hydration);
    app.mount(el);
    await settle();
    expect(el.textContent).toBe('true');
    app.unmount();
    warn.mockRestore();
  });

  it('renders what the server rendered, then the real value', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const listeners = new Set<() => void>();
    window.matchMedia = (() => ({
      matches: true,
      addEventListener: (_: string, f: () => void) => listeners.add(f),
      removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    })) as unknown as typeof window.matchMedia;
    const Comp = defineComponent({
      setup() {
        const wide = new MediaQuery('(min-width: 1px)');
        return () => h('p', String(wide.current));
      },
    });
    // What the server renders: there is no browser there, so the fallback.
    const html = '<p>false</p>';
    const el = document.createElement('div');
    el.innerHTML = html;
    const app = createSSRApp(Comp).use(hydration);
    app.mount(el);
    expect(el.textContent).toBe('false');
    for (let i = 0; i < 5; i++) await nextTick();
    expect(el.textContent).toBe('true');
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('mismatch'))).toEqual([]);
    app.unmount();
    expect(listeners.size).toBe(0);
    warn.mockRestore();
  });
});

describe('createSubscriber', () => {
  it('lets a Vue effect follow a value from outside, and stops with the component', async () => {
    let update!: () => void;
    let stops = 0;
    let value = 1;
    const Comp = defineComponent({
      setup() {
        const subscribe = createSubscriber((u) => {
          update = u;
          return () => stops++;
        });
        return () => (subscribe(), h('i', String(value)));
      },
    });
    const w = mount(Comp);
    expect(w.text()).toBe('1');
    value = 2;
    update();
    await nextTick();
    expect(w.text()).toBe('2');
    w.unmount();
    await nextTick();
    expect(stops).toBe(1);
  });
});

it('reads @re-runes/core/runes as this package in both scripts of a component, and nowhere else in it', () => {
  const first = reRunes()[0] as unknown as { transform(code: string, id: string): { code: string } | null };
  const sfc =
    `<template><p title="it's \`">import { a } from '@re-runes/core/runes'</p></template>\n` +
    `<script lang="ts">\nimport { untrack } from '@re-runes/core/runes';\n</script>\n` +
    `<script setup lang="ts">\nimport { $state } from "@re-runes/core/runes";\nlet a = $state(1);\n</script>\n`;
  const lines = sfc.split('\n');
  const out = first.transform(sfc, '/src/A.vue')!.code.split('\n');
  expect(out[0]).toBe(lines[0]);
  expect([out[2], out[5]]).toEqual(["import { untrack } from '@re-runes/vue';", 'import { $state } from "@re-runes/vue";']);
  // One that does not parse, which Vue reports, does not hide the other.
  const half = first.transform(sfc.replace('let a =', 'let ='), '/src/A.vue')!.code.split('\n');
  expect([half[2], half[5]]).toEqual([out[2], lines[5]]);
});

it("compiles a file that names another package's entry for re-runes as if it named the one of Vue", () => {
  const first = reRunes()[0] as unknown as { transform(code: string, id: string): { code: string } | null };
  const rune = (entry: string) =>
    `import { $state } from '@re-runes/core/runes';\nimport { bind } from '${entry}';\nexport const cart = $state({ n: 0 });\nexport const { query } = bind();`;
  const compiled = (entry: string) => (run(first.transform(rune(entry), '/src/api.rune.ts')!.code, '/src/api.rune.ts').result as { code: string }).code;
  expect(compiled('some-package/re-runes')).toBe(compiled('some-package/re-runes/vue'));
  expect(compiled('some-package/re-runes')).toContain("'some-package/re-runes/vue'");
  const sfc = `<script setup lang="ts">\nimport { bind } from 'some-package/re-runes';\n</script>\n<template>from 'some-package/re-runes'</template>\n`;
  expect(first.transform(sfc, '/src/A.vue')!.code).toBe(sfc.replace('/re-runes', '/re-runes/vue'));
});
