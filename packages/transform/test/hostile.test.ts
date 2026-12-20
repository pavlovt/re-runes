import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';
import { RuneError, transform, type Target } from '../src/index.ts';
import { HOSTILE } from './hostile-inputs.ts';

const one: Target = { package: '@re-runes/one', runtime: '@re-runes/one/internal', framework: 'One' };
const plugins = ['decorators-legacy', 'decoratorAutoAccessors', 'typescript'] as const;

describe('hostile inputs, shared compiler', () => {
  it.each(HOSTILE)('$name', ({ code }) => {
    const input = code.replaceAll('$PKG', one.package);
    parse(input, { sourceType: 'module', plugins: [...plugins] }); // the input is valid
    let out: string | undefined;
    try {
      out = transform(input, 'x.ts', { target: one })?.code;
    } catch (error) {
      expect(error).toBeInstanceOf(RuneError);
      expect((error as RuneError).frame).toMatch(/\|/);
      return;
    }
    if (out !== undefined) parse(out, { sourceType: 'module', plugins: [...plugins] });
  });
});
