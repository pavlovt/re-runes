// An object made while rendering is a new one every time. Only what is in it counts.
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { Defaulted, Limited, Open, Sorted } from '../sources/local-values';

let lines: string[] = [];
const log = (line: string) => void lines.push(line);
const taken = () => lines.splice(0);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  lines = [];
});

test('an effect that uses a local object runs again only when its contents change', () => {
  const { rerender } = render(<Limited limit={1} log={log} />);
  expect(taken()).toEqual(['built 1']);
  rerender(<Limited limit={1} log={log} tick={1} />);
  expect(taken()).toEqual([]);
  rerender(<Limited limit={2} log={log} />);
  expect(taken()).toEqual(['built 2']);
});

test('an assigned $derived of a local array keeps its value until the contents change', () => {
  const items = ['b', 'a'];
  const { rerender } = render(<Sorted items={items} />);
  click('a');
  expect(screen.getByRole('button').textContent).toBe('z');
  rerender(<Sorted items={items} tick={1} />);
  expect(screen.getByRole('button').textContent).toBe('z');
  rerender(<Sorted items={['c', 'd']} />);
  expect(screen.getByRole('button').textContent).toBe('c');
});

test('an effect still runs when a local value made from state changes', () => {
  render(<Open log={log} />);
  expect(taken()).toEqual(['open a']);
  click('0');
  expect(taken()).toEqual([]);
  click('add');
  expect(taken()).toEqual(['open a b']);
  click('finish');
  expect(taken()).toEqual(['open b']);
});

test('the default of a prop does not run an effect again and again', () => {
  const { rerender } = render(<Defaulted log={log} />);
  expect(taken()).toEqual(['counted ']);
  rerender(<Defaulted log={log} tick={1} />);
  expect(taken()).toEqual([]);
});
