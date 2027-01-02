// U-5: every reader of `record[key]` rendered for a change of any key, and every reader of `map.get('a')` for
// `map.set('b', 2)`.
import { act, render } from '@testing-library/react';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { Profiler, StrictMode, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, test } from 'vitest';
import { byKey, chosen, record, resetKeyed, rows } from '../sources/narrow-store.rune';
import * as C from '../sources/narrow-keys';

beforeEach(() => act(resetKeyed));

function counted(child: ReactNode) {
  let renders = 0;
  const wrap = (what: ReactNode) => (
    <Profiler id="it" onRender={() => void renders++}>
      {what}
    </Profiler>
  );
  const view = render(wrap(child));
  renders = 0;
  return {
    text: () => view.container.textContent,
    show: (what: ReactNode) => view.rerender(wrap(what)),
    /** How often it rendered for `change`. */
    for: (change: () => void) => {
      renders = 0;
      act(change);
      return renders;
    },
  };
}

describe.each<[string, () => ReactNode]>([
  ['a prop', () => <C.ByProp id="a" />],
  ['a field of a prop', () => <C.ByProps row={{ id: 'a' }} />],
  ['a constant', () => <C.ByConstant />],
  ['an argument of a hook', () => <C.ByHook id="a" />],
  ['a variable of the render', () => <C.ByLocal id="a" />],
])('an object, by %s', (_, child) => {
  test('renders for that key alone', () => {
    const it = counted(child());
    expect(it.text()).toBe('1');
    expect(it.for(() => void (record.b = 2))).toBe(0);
    expect(it.for(() => void (record.c = 2))).toBe(0);
    expect(it.for(() => void (record.a = 2))).toBe(1);
    expect(it.text()).toBe('2');
  });
});

test.each([
  ['an imported key', () => <C.ByImport />],
  ['after a return', () => <C.AfterReturn id="a" />],
])('%s is followed, if need be with all of it', (_, child) => {
  const it = counted(child());
  act(() => void (record.b = 2));
  act(() => void (record.a = 2));
  expect(it.text()).toBe('2');
});

test('in a loop', () => {
  const it = counted(<C.InLoop ids={['a', 'b']} />);
  act(() => void (record.b = 2));
  expect(it.text()).toBe('1 2');
});

test('a written key and a computed one', () => {
  const it = counted(<C.ByBoth id="b" />);
  expect(it.for(() => void (record.c = 1))).toBe(0);
  expect(it.for(() => void (record.a = 5))).toBe(1);
  expect(it.for(() => void (record.b = 6))).toBe(1);
  expect(it.text()).toBe('5 6');
});

test('a key that changes, and back to one that changed meanwhile', () => {
  const it = counted(<C.ByProp id="a" />);
  it.show(<C.ByProp id="b" />);
  expect(it.for(() => void (record.a = 2))).toBe(0);
  expect(it.for(() => void (record.b = 3))).toBe(1);
  expect(it.text()).toBe('3');
  it.show(<C.ByProp id="a" />);
  expect(it.text()).toBe('2');
  expect(it.for(() => void (record.b = 4))).toBe(0);
  expect(it.for(() => void (record.a = 5))).toBe(1);
  expect(it.text()).toBe('5');
});

test('a key that is not there yet, and one that goes', () => {
  const it = counted(<C.ByProp id="c" />);
  expect(it.text()).toBe('none');
  expect(it.for(() => void (record.c = 1))).toBe(1);
  expect(it.text()).toBe('1');
  expect(it.for(() => void delete record.c)).toBe(1);
  expect(it.text()).toBe('none');
});

test('what the key holds changes inside, or is replaced', () => {
  const it = counted(<C.Deep id="a" />);
  expect(it.for(() => void rows.b!.n++)).toBe(0);
  expect(it.for(() => void rows.a!.n++)).toBe(1);
  expect(it.text()).toBe('2');
  expect(it.for(() => void (rows.a = { n: 7 }))).toBe(1);
  expect(it.for(() => void rows.a!.n++)).toBe(1);
  expect(it.text()).toBe('8');
});

test('a prop that is not there is not read', () => {
  const it = counted(<C.Guarded />);
  expect(it.text()).toBe('no row');
  it.show(<C.Guarded row={{ id: 'a' }} />);
  expect(it.for(() => void (record.b = 2))).toBe(0);
  expect(it.for(() => void (record.a = 2))).toBe(1);
  expect(it.text()).toBe('2');
});

describe('a ReactiveMap', () => {
  test.each([
    ['a prop', () => <C.MapGet id="a" />],
    ['a written key', () => <C.MapWritten />],
    ['a key of parts', () => <C.MapPart id="a" />],
  ])('get by %s renders for that key alone', (_, child) => {
    const it = counted(child());
    expect(it.for(() => void byKey.set('b', { n: 2 }))).toBe(0);
    expect(it.for(() => void byKey.get('b')!.n++)).toBe(0);
    expect(it.for(() => void byKey.set('c', { n: 2 }))).toBe(0);
    expect(it.for(() => void byKey.set('a', { n: 2 }))).toBe(1);
    expect(it.text()).toBe('2');
    expect(it.for(() => void byKey.delete('a'))).toBe(1);
    expect(it.text()).toBe('none');
    expect(it.for(() => void byKey.set('a', { n: 3 }))).toBe(1);
    expect(it.text()).toBe('3');
    expect(it.for(() => byKey.clear())).toBe(1);
    expect(it.text()).toBe('none');
  });

  test('has', () => {
    const it = counted(<C.MapHas id="c" />);
    expect(it.for(() => void byKey.set('b', { n: 2 }))).toBe(0);
    expect(it.for(() => void byKey.set('c', { n: 2 }))).toBe(1);
    expect(it.text()).toBe('true');
  });

  test('size beside get', () => {
    const it = counted(<C.MapSize id="a" />);
    expect(it.for(() => void byKey.set('b', { n: 2 }))).toBe(0);
    expect(it.for(() => void byKey.set('c', { n: 2 }))).toBe(1);
    expect(it.text()).toBe('3 1');
  });

  test('any other read follows all of it', () => {
    const it = counted(<C.MapAll id="a" />);
    expect(it.for(() => void byKey.set('c', { n: 2 }))).toBe(1);
    expect(it.text()).toBe('3 1');
  });

  test('a key that changes, and back', () => {
    const it = counted(<C.MapGet id="a" />);
    it.show(<C.MapGet id="b" />);
    expect(it.for(() => void byKey.set('a', { n: 2 }))).toBe(0);
    it.show(<C.MapGet id="a" />);
    expect(it.text()).toBe('2');
    expect(it.for(() => void byKey.set('a', { n: 3 }))).toBe(1);
    expect(it.text()).toBe('3');
  });

  test('in StrictMode, which subscribes twice', () => {
    const it = counted(
      <StrictMode>
        <C.MapGet id="a" />
      </StrictMode>,
    );
    expect(it.for(() => void byKey.set('b', { n: 2 }))).toBe(0);
    act(() => void byKey.set('a', { n: 2 }));
    expect(it.text()).toBe('2');
  });
});

test('has of a ReactiveSet', () => {
  const it = counted(<C.SetHas id="a" />);
  expect(it.for(() => void chosen.add('b'))).toBe(0);
  expect(it.for(() => void chosen.add('a'))).toBe(1);
  expect(it.text()).toBe('true');
  expect(it.for(() => chosen.clear())).toBe(1);
  expect(it.text()).toBe('false');
});

// A server answers for any key that a visitor sends, and follows nothing.
test('a render on a server keeps nothing for a key', async () => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc') as () => void;
  const asked = () => {
    const key = {};
    expect(renderToString(<C.MapGet id={key as string} />)).toContain('none');
    return new WeakRef(key);
  };
  const refs = [asked(), asked()];
  await new Promise((done) => setTimeout(done));
  gc();
  expect(refs.map((ref) => ref.deref())).toEqual([undefined, undefined]);
});

describe('found in the review of U-5', () => {
  test('a function that reads the state is called before the line that makes the key', () => {
    const view = counted(<C.CalledEarly id="b" />);
    expect(view.text()).toBe('1 1');
    expect(view.for(() => void (record.b = 5))).toBe(1);
    expect(view.text()).toBe('1 5');
  });

  test('a bigint as the key, beside another key', () => {
    record['5'] = 7;
    const view = counted(<C.ByBoth id={5n as unknown as string} />);
    expect(view.text()).toBe('1 7');
    expect(view.for(() => void (record['5'] = 8))).toBe(1);
    expect(view.text()).toBe('1 8');
  });

  test("`map['get'](key)` beside a `map.get(key)`", () => {
    const view = counted(<C.MapQuoted id="a" other="b" />);
    expect(view.for(() => void byKey.set('b', { n: 2 }))).toBe(1);
    expect(view.text()).toBe('1 2');
  });
});
