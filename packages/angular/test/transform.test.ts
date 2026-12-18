import { describe, expect, it } from 'vitest';
import { transform } from '../src/transform.ts';

describe('the Angular target', () => {
  it('imports every helper from @re-runes/angular/internal and adds no markRaw', () => {
    const out = transform(
      `import { $state, $derived, $effect } from '@re-runes/angular';\nexport class C { n = $state(1); d = $derived(this.n * 2); constructor() { $effect(() => { this.n; }); } }\n`,
      'c.ts',
    )!.code;
    expect(out).toContain("from '@re-runes/angular/internal'");
    expect(out).not.toContain('markRaw');
    expect(out).not.toContain("from 'vue'");
    expect(out).toContain('$$effect(');
  });

  it('keeps a declared type, for the type check that Angular makes of the output', () => {
    const out = transform(`import { $state } from '@re-runes/angular';\nexport class C { log: string[] = $state([]); }\n`, 'c.ts')!.code;
    expect(out).toContain('$$ref<string[]>([])');
    expect(out).toContain('get log(): string[]');
  });

  it('refuses $inspect.trace(): Angular does not tell what made an effect run', () => {
    expect(() => transform(`import { $effect, $inspect } from '@re-runes/angular';\n$effect(() => { $inspect.trace('a'); });`, 'c.ts')).toThrow(/\$inspect\.trace is not available in Angular/);
  });

  it('turns $effect.tracking() into the runtime helper, and takes no argument', () => {
    const out = transform(`import { $effect } from '@re-runes/angular';\nexport const t = () => $effect.tracking();\n`, 'c.ts')!.code;
    expect(out).toContain('$$tracking()');
    expect(() => transform(`import { $effect } from '@re-runes/angular';\n$effect.tracking(1);`, 'c.ts')).toThrow(/takes nothing/);
  });

  it('is null for a file of another package, and names Angular in a message', () => {
    expect(transform(`import { $state } from '@re-runes/vue';\nlet a = $state(1);`, 'c.ts')).toBeNull();
    expect(() => transform(`import { $state } from '@re-runes/angular';\n$state.nothing(1);`, 'c.ts')).toThrow(/unknown rune/);
  });
});
