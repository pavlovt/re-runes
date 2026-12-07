// The effect hooks themselves, as generated code calls them.
import { act, render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { state } from '../../src/core/proxy';
import { useEffectRune, usePreEffectRune } from '../../src/internal';

// Fast Refresh gives a component new code while its effects stay started, as a
// function that changes without its inputs changing does here.
test.each([
  ['useEffectRune', useEffectRune],
  ['usePreEffectRune', usePreEffectRune],
])('%s: the next run uses the function of the latest render', (_, useHook) => {
  const count = state(0);
  const lines: string[] = [];
  function Component({ version }: { version: string }) {
    useHook(() => void lines.push(`${version} ${count.get()}`), []);
    return null;
  }

  const { rerender } = render(<Component version="old" />);
  rerender(<Component version="new" />);
  expect(lines).toEqual(['old 0']);
  act(() => void count.set(1));
  expect(lines).toEqual(['old 0', 'new 1']);
});
