// Open bugs found in the ports of Umami (U-n), Chartbrew (C-n) and Docmost (D-n) to re-runes. `test.fails` says
// what should happen: when one is fixed its test turns red, and the `.fails` goes. The tests beside them that
// pass show that the rest of the case works, so that a `test.fails` fails for its reason only.
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, inject, test, vi, type MockInstance } from 'vitest';
import {
  FamilyFromFunction,
  FamilyInObject,
  PlainFamily,
  Queries,
  RowCount,
  Shown,
  Styled,
  Unstyled,
} from '../sources/ports';
import { client, loadQueries, setRows, thing } from '../sources/ports.rune';

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const text = () => screen.getByText(/.*/, { selector: 'p' }).textContent;
const answered = () => act(async () => {});

// U-21 and D-41: the component stays at `loading` for ever: no request, no error and no warning.
describe('U-21, D-41: a component that reads a member of a family of `keyed` shows its answer', () => {
  test('when the family is an export', async () => {
    render(<PlainFamily id="a" />);
    await answered();
    expect(text()).toBe('data of a');
  });

  test.fails('when the family is held in an exported object', async () => {
    render(<FamilyInObject id="a" />);
    await answered();
    expect(text()).toBe('data of a');
  });

  test.fails('when an exported function gives the family', async () => {
    render(<FamilyFromFunction id="a" />);
    await answered();
    expect(text()).toBe('data of a');
  });
});

// C-8: development warns that the component "read `team` of shared state while rendering, but it does not follow
// that state". Only the source of the resource reads it, and the component does update.
describe('C-8: a component that reads a resource through a selector', () => {
  // The first test here: the warning comes once for each state and key.
  test.fails('gets no warning about the state that the source reads', async () => {
    render(<Queries />);
    await act(async () => void loadQueries('two'));
    expect(warn.mock.calls).toEqual([]);
  });

  test('updates when the state that the source reads changes', async () => {
    render(<Queries />);
    await act(async () => void loadQueries('one'));
    expect(text()).toBe('query of one');
  });
});

// C-15: what a selector gives is searched for state at every depth on each render, also what is `$state.raw` and
// did not change: 411 ms for each render beside 100,000 rows. React Compiler keeps what the selector gave.
(inject('compiler') ? test : test.fails)('C-15: a render does not go through a `$state.raw` list that did not change', () => {
  let looked = 0;
  const row = new Proxy(
    { id: 1 },
    {
      ownKeys(target) {
        looked++;
        return Reflect.ownKeys(target);
      },
    },
  );
  setRows([row]);
  const { rerender } = render(<RowCount again={0} />);
  looked = 0;
  rerender(<RowCount again={1} />);
  expect(looked).toBe(0);
});

// U-7 and D-15: every object that a component with state imports is asked for the symbol of re-runes. Vitest's
// stand-in for a CSS module makes text of any key: "Cannot convert a Symbol value to a string".
describe('U-7, D-15: a component that reads state', () => {
  test('renders', () => {
    render(<Unstyled />);
    expect(text()).toBe('0');
  });

  test.fails('renders with an imported object that takes no symbol as a key', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Styled />);
    expect(text()).toBe('0');
  });
});

// U-22: a client with a cache hears that an answer is old while nothing shows the resource, and can say so only
// in its `follow`, which starts after the first render. So that render has the old answer as a settled one.
describe('U-22: an answer that its client dropped while nothing read the resource', () => {
  async function shownAgain() {
    thing.clear();
    client.answer = 1;
    client.dropped = false;
    render(<Shown log={[]} />);
    await answered();
    cleanup();
    await answered();
    client.answer = 2;
    client.dropped = true;
    const log: string[] = [];
    render(<Shown log={log} />);
    await answered();
    return log;
  }

  test('is asked for again', async () => {
    expect((await shownAgain()).at(-1)).toBe('thing:2');
  });

  test.fails('is shown as loading from the first render', async () => {
    expect((await shownAgain())[0]).toMatch(/ loading$/);
  });
});
