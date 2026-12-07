// What only code with runes can express, so only the runes projects run these.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { Greeting, Nested, Theme } from '../sources/effect-patterns';
import { mirrored, settings } from '../sources/effect-patterns-store.rune';

let lines: string[] = [];
const log = (line: string) => void lines.push(line);
const taken = () => lines.splice(0);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  act(() => void (settings.theme = 'light'));
  mirrored.length = 0;
  lines = [];
});

test('an effect restarts for what a local function reads through a $derived', () => {
  const { rerender } = render(<Greeting name="a" log={log} />);
  expect(taken()).toEqual(['hello a']);
  rerender(<Greeting name="a" log={log} />);
  expect(taken()).toEqual([]);
  rerender(<Greeting name="b" log={log} />);
  expect(taken()).toEqual(['hello b']);
});

test('an effect follows state of a module', () => {
  render(<Theme log={log} />);
  expect(taken()).toEqual(['theme light']);
  act(() => void (settings.theme = 'dark'));
  expect(taken()).toEqual(['theme dark']);
});

test('an effect inside an effect runs and stops with it', () => {
  const { unmount } = render(<Nested log={log} />);
  expect(taken()).toEqual(['outer 0 0', 'inner 0']);
  click('inner');
  expect(taken()).toEqual(['inner stopped', 'inner 1']);
  click('outer');
  expect(taken()).toEqual(['inner stopped', 'outer 1 1', 'inner 1']);
  unmount();
  expect(taken()).toEqual(['inner stopped']);
});

test('$effect.root at module level runs at once, without a component', () => {
  settings.theme = 'dark';
  settings.theme = 'blue';
  expect(mirrored).toEqual(['dark', 'blue']);
});
