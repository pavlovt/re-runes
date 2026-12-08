// @vitest-environment node
// Client Components rendered on the server, as generated code is.
import { renderToString } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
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
