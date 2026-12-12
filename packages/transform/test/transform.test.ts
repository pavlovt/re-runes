import { describe, expect, it } from 'vitest';
import { RuneError, transform, type Target } from '../src/index.ts';

// A framework with one runtime module, and no `markRaw`, as Angular.
const one: Target = { package: '@re-runes/one', runtime: '@re-runes/one/internal', framework: 'One' };
const IMPORT = `import { $state, $derived } from '@re-runes/one';\n`;
const run = (body: string, target: Target = one) => transform(IMPORT + body, 'x.ts', { target })!.code;

describe('the target', () => {
  it('leaves a file alone that does not import its package', () => {
    expect(transform(`import { $state } from '@re-runes/vue';\nlet a = $state(1);`, 'x.ts', { target: one })).toBeNull();
  });

  it('imports every helper from the one runtime module and adds no markRaw', () => {
    const out = run(`export class C { n = $state(1); d = $derived(this.n * 2); }\nlet a = $state(1); a++; export const f = () => a;`);
    expect(out).toContain(`import { ref as $$ref, computed as $$computed } from '@re-runes/one/internal'`);
    expect(out).not.toContain('markRaw');
    expect(out).not.toContain("from 'vue'");
  });

  it('imports the helpers of the framework from its module, and marks instances when asked', () => {
    const out = run(`export class C { n = $state(1); }`, { ...one, external: { module: 'fw', names: ['ref', 'markRaw'] }, markRaw: true });
    expect(out).toContain(`from 'fw'`);
    expect(out).toContain('$$markRaw(this)');
  });

  it('names the framework in a message and in the code frame', () => {
    const code = `import { $effect } from '@re-runes/one';\n$effect.tracking();`;
    expect(() => transform(code, 'x.ts', { target: one })).toThrow(/not available in One/);
    expect(() => transform(code, 'x.ts', { target: one })).toThrow(RuneError);
  });
});

describe('a declared type of a field', () => {
  it('goes to the accessors and to the helper as its type argument', () => {
    const out = run(`export class C { log: string[] = $state([]); d: number = $derived(1); }`);
    expect(out).toContain('#log = $$ref<string[]>([])');
    expect(out).toContain('get log(): string[]');
    expect(out).toContain('set log(v: string[])');
    expect(out).toContain('#d = $$computed<number>(() => (1))');
    expect(out).toContain('get d(): number');
  });

  it('keeps an explicit type argument of the call', () => {
    const out = run(`export class C { items: string[] = $state<string[]>([]); }`);
    expect(out).toContain('$$ref<string[]>([])');
    expect(out).not.toContain('<string[]><string[]>');
  });
});
