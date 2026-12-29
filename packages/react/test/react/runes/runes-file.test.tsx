// A rune file that imports from `@re-runes/core/runes`, as React runs it.
import { act, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { ended, steps } from '../../../../core/test/runes/index';
import { Shown } from '../sources/runes-file';
import * as runes from '../../../../core/src/runes';
import * as reactivity from '../../../../core/src/runes-reactivity';
import * as window from '../../../../core/src/runes-window';
import * as ownRunes from '../../../src/index';
import * as ownReactivity from '../../../src/reactivity';
import * as ownWindow from '../../../src/window';

test('one rune file for every framework', async () => {
  const { unmount } = render(<Shown />);
  expect(screen.getByTestId('shown').textContent).toBe('0 - closed true none');
  for (const [name, step, text] of steps) {
    await act(async () => step());
    expect(screen.getByTestId('shown').textContent, name).toBe(text);
  }
  expect(ended()).toEqual({ asked: ['saved'], logged: [0, 2] });
  unmount();
});

test('the package has every name of `@re-runes/core/runes`, with a type that fits', () => {
  // A name that is missing here, or is of another type, is a type error.
  const all: [typeof runes, typeof reactivity, typeof window] = [ownRunes, ownReactivity, ownWindow];
  for (const [i, shared] of [runes, reactivity, window].entries()) {
    expect(Object.keys(all[i]!)).toEqual(expect.arrayContaining(Object.keys(shared)));
  }
});
