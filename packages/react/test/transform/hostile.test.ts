import { parse } from '@babel/parser';
import { describe, expect, test } from 'vitest';
import { HOSTILE } from '../../../transform/test/hostile-inputs.ts';
import { RuneError, transform } from '../../src/transform';

const plugins = ['decorators-legacy', 'decoratorAutoAccessors', 'typescript'] as const;

describe('hostile inputs, React compiler', () => {
  test.each(HOSTILE)('$name', ({ code }) => {
    const input = code.replaceAll('$PKG', '@re-runes/react');
    parse(input, { sourceType: 'module', plugins: [...plugins] }); // the input is valid
    let out: string | undefined;
    try {
      out = transform(input, 'x.rune.ts')?.code;
    } catch (error) {
      expect(error).toBeInstanceOf(RuneError);
      expect((error as RuneError).frame).toMatch(/\|/);
      return;
    }
    if (out !== undefined) parse(out, { sourceType: 'module', plugins: [...plugins] });
  });
});
