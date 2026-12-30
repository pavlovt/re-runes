// A value that `createSubscriber` follows, in a field of a class: `start` runs while a component that
// read it is there, and each `update` renders again.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, Suspense, type ReactElement } from 'react';
import { expect, test } from 'vitest';
import { renders } from '../helpers';
import { own, shared, sharedGetter, type Own } from '../sources/outside-held.rune';
import * as C from '../sources/outside-held';

const text = () => screen.getByTestId('n').textContent;
const write = (from: Own, n: number) => act(() => from.write(n));

const READERS: [string, (from: Own) => ReactElement][] = [
  ['a $state.raw field', (from) => <C.ReadsField from={from} />],
  ['a $derived field', (from) => <C.ReadsDerived from={from} />],
  ['a getter', (from) => <C.ReadsGetter from={from} />],
  ['a method', (from) => <C.ReadsMethod from={from} />],
  ['a field of an instance in a field', (from) => <C.ReadsNested from={from} />],
  ['an object in the object of a field', (from) => <C.ReadsDeeper from={from} />],
  ['a $derived of the component', (from) => <C.ReadsInDerived from={from} />],
  ['a memo child with no runes', (from) => <C.ReadsInChild from={from} />],
  ['a field that an effect of the class reads too', (from) => <C.ReadsWithEffect from={from} />],
];

for (const strict of [false, true]) {
  const wrap = (element: ReactElement) => (strict ? <StrictMode>{element}</StrictMode> : element);

  test.each(READERS)(`through %s${strict ? ', in StrictMode' : ''}`, (_, element) => {
    const from = own();
    const { unmount } = render(wrap(element(from)));
    expect(text()).toBe('0');
    expect(from.listening()).toBe(1);
    write(from, 1);
    expect(text()).toBe('1');
    write(from, 2);
    expect(text()).toBe('2');
    // Once for StrictMode's first mount, and not again for an update.
    expect(from.log).toEqual(strict ? { starts: 2, stops: 1 } : { starts: 1, stops: 0 });
    unmount();
    expect(from.listening()).toBe(0);
    expect(from.log.stops).toBe(from.log.starts);
  });
}

test.each([
  ['a field', shared, <C.ReadsModule />],
  ['a getter', sharedGetter, <C.ReadsModuleGetter />],
] as const)('through %s of an instance of a module, by two components, one after the other', (_, from, element) => {
  const first = render(element);
  expect(from.listening()).toBe(1);
  write(from, 1);
  expect(text()).toBe('1');
  const second = render(<div data-testid="second">{element}</div>);
  expect(from.log).toEqual({ starts: 1, stops: 0 });
  first.unmount();
  expect(from.listening()).toBe(1);
  write(from, 2);
  expect(screen.getByTestId('second').textContent).toBe('2');
  second.unmount();
  expect(from.log).toEqual({ starts: 1, stops: 1 });

  // It changed while nobody listened.
  from.write(3);
  const third = render(element);
  expect(text()).toBe('3');
  write(from, 4);
  expect(text()).toBe('4');
  third.unmount();
  expect(from.listening()).toBe(0);
});

test('an update renders once', () => {
  const from = own();
  render(<C.ReadsField from={from} />);
  const before = renders.field!;
  write(from, 1);
  expect(renders.field).toBe(before + 1);
});

test('a component that does not read it does not start it', () => {
  const from = own();
  render(<C.ReadsOther from={from} />);
  expect(from.log.starts).toBe(0);
});

test('a render that is thrown away leaves nothing behind', async () => {
  const from = own();
  const never = new Promise<void>(() => {});
  let unmount!: () => void;
  await act(async () => {
    ({ unmount } = render(
      <Suspense fallback="waiting">
        <C.ReadsAndSuspends from={from} promise={never} />
      </Suspense>,
    ));
  });
  unmount();
  expect(from.log.starts).toBe(0);
});

test('only the one that is read is started', () => {
  const a = own('a');
  const b = own('b');
  render(<C.ReadsOneOfTwo a={a} b={b} />);
  expect([a.log.starts, b.log.starts]).toEqual([1, 0]);
});

test('one that is read after the component was mounted', () => {
  const from = own();
  const { unmount } = render(<C.ReadsLater from={from} />);
  expect(from.log.starts).toBe(0);
  fireEvent.click(screen.getByTestId('n'));
  expect(from.listening()).toBe(1);
  write(from, 1);
  expect(text()).toBe('1');
  unmount();
  expect(from.listening()).toBe(0);
});

test('one that is replaced is stopped, and the new one is followed', () => {
  const a = own('a');
  const b = own('b');
  const { unmount } = render(<C.Replaces a={a} b={b} />);
  fireEvent.click(screen.getByTestId('n'));
  expect([a.listening(), b.listening()]).toEqual([0, 1]);
  write(b, 5);
  expect(text()).toBe('5');
  unmount();
  expect(b.listening()).toBe(0);
});

test('a write to another field does not stop and start it', () => {
  const from = own();
  render(<C.WritesOther from={from} />);
  fireEvent.click(screen.getByTestId('n'));
  expect(text()).toBe('0 1');
  write(from, 1);
  expect(text()).toBe('1 1');
  expect(from.log).toEqual({ starts: 1, stops: 0 });
});

test('a plain object over state of its own, in a field', () => {
  render(<C.ReadsCount />);
  fireEvent.click(screen.getByTestId('n'));
  expect(text()).toBe('1');
});

test.each([
  ['a $derived list', <C.ListsDerived from={own()} />],
  ['a field', <C.ListsField from={own()} />],
  ['a method', <C.ListsCall from={own()} />],
  ['a $derived list after a read above it', <C.ListsAfterReading from={own()} />],
  ['a $derived list with an effect that reads the value', <C.ListsWithEffect from={own()} />],
] as const)('in a list that captures the instance, through %s', (_, element) => {
  const { from } = element.props;
  render(element);
  expect(text()).toBe('00');
  write(from, 1);
  expect(text()).toBe('11');
  write(from, 2);
  expect(text()).toBe('22');
});

test.each([
  ['a $derived list', <C.ListsSteps from={own()} />],
  ['a field', <C.ListsStep from={own()} />],
  ['a method', <C.ListsStepCall from={own()} />],
] as const)('in a list that captures the instance, state of its own through %s', (_, element) => {
  render(element);
  expect(text()).toBe('00');
  fireEvent.click(screen.getByTestId('n').firstElementChild!);
  expect(text()).toBe('11');
  fireEvent.click(screen.getByTestId('n').firstElementChild!);
  expect(text()).toBe('22');
});
