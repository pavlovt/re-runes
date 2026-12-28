// @vitest-environment node
// Client Components rendered on the server, as generated code is.
import { renderToString } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { createContextStore, useFactory } from '../../src/index';
import {
  field,
  proxy,
  state,
  useModuleRune,
  useRuneScope,
  useStateRune,
  withRunes,
} from '../../src/internal';

const MESSAGE = 'while rendering on the server';
const count = state(0);
const store = proxy({ names: ['a'] });
class Box {
  size = field(this, 'size', 0);
}
const box = new Box();

const writing = (write: () => void) =>
  withRunes(function Writes() {
    useRuneScope();
    write();
    return <p />;
  });

describe('a component rendered on the server cannot change module state', () => {
  test.each([
    ['$state', () => count.set(1)],
    ['a property', () => void (store.names = ['b'])],
    ['a class field', () => box.size.set(1)],
  ])('%s', (_, write) => {
    const Writes = writing(write);
    expect(() => renderToString(<Writes />)).toThrow(MESSAGE);
    expect([count.get(), store.names, box.size.get()]).toEqual([0, ['a'], 0]);
  });
});

test('reads module state', () => {
  const Reads = withRunes(function Reads() {
    const scope = useRuneScope();
    return <p>{useModuleRune(scope, store).get().names}</p>;
  });
  expect(renderToString(<Reads />)).toBe('<p>a</p>');
});

test('changes state of its own', () => {
  const Local = withRunes(function Local() {
    const scope = useRuneScope();
    const made = useStateRune(scope, 0);
    if (made.get() === 0) made.set(1);
    return <p>{made.get()}</p>;
  });
  expect(renderToString(<Local />)).toBe('<p>1</p>');
});

test('module state can be changed again afterwards', () => {
  count.set(2);
  expect(count.get()).toBe(2);
  count.set(0);
});

test('a context store belongs to its request, so rendering may change it', () => {
  const [Provider, useStore] = createContextStore((start: number) => proxy({ n: start }));
  const Writes = withRunes(function Writes() {
    useRuneScope();
    const counter = useStore();
    counter.n++;
    return <p>{counter.n}</p>;
  });
  const html = (start: number) =>
    renderToString(
      <Provider initial={start}>
        <Writes />
      </Provider>,
    );
  expect([html(1), html(5)]).toEqual(['<p>2</p>', '<p>6</p>']);
});

// A factory can make a module's state on its first call, so on the server what it makes is not the component's own.
test('a module singleton that a useFactory factory makes on the server stays shared', () => {
  let one: { user: string | null } | undefined;
  function Makes() {
    useFactory(() => (one ??= proxy<{ user: string | null }>({ user: null })));
    return <p />;
  }
  renderToString(<Makes />);
  const Writes = writing(() => void (one!.user = 'alice'));
  expect(() => renderToString(<Writes />)).toThrow(MESSAGE);
});
