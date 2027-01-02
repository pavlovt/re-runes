// Bugs found in the ports of Umami (U-n), Chartbrew (C-n) and Docmost (D-n) to re-runes. A `test.fails` is one that
// is open, and says what should happen: when it is fixed its test turns red, and the `.fails` goes. The tests beside
// it that pass show that the rest of the case works, so that a `test.fails` fails for its reason only.
import { act, cleanup, render, screen } from '@testing-library/react';
import { Profiler, StrictMode, Suspense, startTransition } from 'react';
import { afterEach, beforeEach, describe, expect, inject, test, vi, type MockInstance } from 'vitest';
import {
  AsksOnce,
  CallsClient,
  ConfigUser,
  DataShown,
  FamilyBesideMethod,
  FamilyByKey,
  FamilyFromFunction,
  FamilyFromGetter,
  FamilyInFactory,
  FamilyInFrozen,
  FamilyInHandler,
  FamilyInList,
  FamilyInObject,
  FamilyInResult,
  GivesToThrown,
  KeptCount,
  LateFamily,
  Makes,
  MemberOfPicked,
  Mocked,
  PlainFamily,
  Queries,
  RowCount,
  Shown,
  Stubbed,
  Styled,
  Throws,
  ToldShown,
  TwoCounts,
  TwoMembers,
  Unstyled,
} from '../sources/ports';
import { addLate, client, config, counts, fresh, holder, kept, loadQueries, picked, plainData, session, setData, setRows, teller, thing, toldThing, tokens } from '../sources/ports.rune';
import type { Client, Kept } from '../sources/ports-client';

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const text = () => screen.getByText(/.*/, { selector: 'p' }).textContent;
const answered = () => act(async () => {});

// U-21 and D-41: the component stayed at `loading` for ever: no request, no error and no warning.
describe('U-21, D-41: a component that reads a member of a family of `keyed` shows its answer', () => {
  test('when the family is an export', async () => {
    render(<PlainFamily id="a" />);
    await answered();
    expect(text()).toBe('data of a');
  });

  test('when the family is held in an exported object', async () => {
    render(<FamilyInObject id="a" />);
    await answered();
    expect(text()).toBe('data of a');
  });

  test('when an exported function gives the family', async () => {
    render(<FamilyFromFunction id="a" />);
    await answered();
    expect(text()).toBe('data of a');
  });

  test.each([
    ['by a key that is a variable', <FamilyByKey id="b" type="user" />, 'data of b'],
    ['in a list in an object', <FamilyInList id="b" />, 'data of b'],
    ['in a frozen object and list', <FamilyInFrozen id="b" />, 'data of b, data of b'],
    ['given by a getter', <FamilyFromGetter id="b" />, 'data of b'],
    ['beside a method that reads state', <FamilyBesideMethod id="b" />, 'data of b 0'],
    ['in an object that a function gives', <FamilyInResult id="b" />, 'data of b'],
    ['in what a factory made for the component', <FamilyInFactory id="b" />, 'data of b'],
  ])('when it is %s', async (_, element, shows) => {
    render(element);
    await answered();
    expect(text()).toBe(shows);
  });

  test('beside a method that reads state, which is still followed', async () => {
    render(<FamilyBesideMethod id="a" />);
    await answered();
    act(() => void (holder.count = 1));
    expect(text()).toBe('data of a 1');
    act(() => void (holder.count = 0));
  });

  test('when it came into the object after a component had read that', async () => {
    const { rerender } = render(<LateFamily id="a" />);
    expect(text()).toBe('loading');
    addLate();
    rerender(<LateFamily id="b" />);
    await answered();
    expect(text()).toBe('data of b');
  });

  test('when the key changes, and after a write in a handler', async () => {
    const { rerender } = render(<FamilyInHandler id="x" />);
    await answered();
    rerender(<FamilyInHandler id="y" />);
    await answered();
    expect(text()).toBe('data of y');
    act(() => screen.getByRole('button').click());
    expect(text()).toBe('written');
  });

  test('and nothing holds the member after an unmount', async () => {
    const { unmount } = render(<TwoMembers a="u" b="v" />);
    await answered();
    expect(fresh.user.get('u')!._held()).toBe(true);
    unmount();
    await answered();
    expect(fresh.user.get('u')!._held()).toBe(false);
  });
});

// With React Compiler the call whose argument stays the same is skipped, and what it had read was forgotten when
// the other one ran.
describe('two calls of one function, when the argument of one changes', () => {
  test('both are still followed', () => {
    const { rerender } = render(<TwoCounts a="a" b="b" />);
    rerender(<TwoCounts a="a" b="c" />);
    act(() => void (counts.a = 1));
    expect(text()).toBe('1 0');
    act(() => void (counts.c = 2));
    expect(text()).toBe('1 2');
    act(() => Object.assign(counts, { a: 0, c: 0 }));
  });

  test('both members of a family in an object are, and the one that was left is let go', async () => {
    for (const id of ['1', '2', '3']) await fresh.user.of(id).load();
    const { rerender } = render(<TwoMembers a="1" b="2" />);
    await answered();
    rerender(<TwoMembers a="1" b="3" />);
    await answered();
    act(() => fresh.user.get('1')!.set('new'));
    expect(text()).toBe('new 3');
    await answered();
    expect(fresh.user.get('2')!._held()).toBe(false);
    act(() => fresh.user.get('3')!.set('newer'));
    expect(text()).toBe('new newer');
  });

  test('and so is what the function read that gave the family', async () => {
    for (const id of ['4', '5']) await fresh.user.of(id).load();
    const { rerender } = render(<MemberOfPicked id="4" />);
    rerender(<MemberOfPicked id="5" />);
    expect(text()).toBe('5');
    act(() => void (picked.n = -1));
    await answered();
    expect(text()).toBe('data of 5');
    act(() => void (picked.n = 0));
  });
});

// U-35: `useQuery(api, url)` of getby asks `api` more often in the render that brings another address. The render after
// that got another `api`, so the query was made again and its request was sent twice.
describe.each(['callable', 'plain'] as const)('U-35: a client that is asked less often than in the render before (%s)', (kind) => {
  test('is the same one while nothing that it read has changed', () => {
    const made: Client[] = [];
    const show = (times: number, url = '/a') => <CallsClient kind={kind} url={url} times={times} made={made} />;
    const { rerender } = render(show(1));
    rerender(show(3));
    for (let i = 0; i < 3; i++) rerender(show(1));
    expect(made).toHaveLength(1);
  });

  test('is replaced when that has changed, also after such a render', () => {
    const made: Client[] = [];
    const show = (times: number) => <CallsClient kind={kind} url="/a" times={times} made={made} />;
    const { rerender } = render(show(3));
    rerender(show(1));
    rerender(show(1));
    act(() => void (session.token = 'y'));
    expect(text()).toBe('y');
    expect(made).toHaveLength(2);
    act(() => void (session.token = 'x'));
    expect(text()).toBe('x');
  });
});

// A client whose methods read state of their own for each address. React renders a component again at once when it sets
// state while rendering, and from the start when it suspended: the client has to stay the same in both, or what a
// library keeps for it is lost (found in the first fix of D-63).
describe.each(['callable', 'plain'] as const)('D-63: another address for a client (%s)', (kind) => {
  beforeEach(() => void Object.assign(tokens, { a: 'of a', b: 'of b', c: 'of c' }));

  test('a hook that keeps the promise that it throws comes back', async () => {
    const made: string[] = [];
    const kept: Kept = new Map();
    const show = (url: string) => (
      <Suspense fallback={<i>waiting</i>}>
        <Throws kind={kind} url={url} kept={kept} made={made} />
      </Suspense>
    );
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(show('a'))));
    for (const url of ['b', 'c']) {
      await act(async () => view.rerender(show(url)));
      await act(async () => {});
      expect(view.container.querySelector('i')).toBeNull();
      expect(text()).toBe(`of ${url}`);
    }
    expect(made).toEqual(['b', 'c']);
  });

  test('a transition to it that is thrown away leaves the client as it was, and nothing followed', async () => {
    const made: string[] = [];
    const kept: Kept = new Map();
    let renders = 0;
    const show = (url: string) => (
      <Suspense fallback={<i>waiting</i>}>
        <Profiler id="p" onRender={() => void renders++}>
          <Throws kind={kind} url={url} kept={kept} made={made} />
        </Profiler>
      </Suspense>
    );
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(show('a'))));
    act(() => {
      startTransition(() => view.rerender(show('b')));
    });
    act(() => view.rerender(show('a')));
    await act(async () => {});
    expect(text()).toBe('of a');
    expect(made).toEqual(['b']);
    renders = 0;
    act(() => void (tokens.b = 'unseen'));
    expect(renders).toBe(0);
  });

  test.each([true, false])('a hook makes its own once for each, and follows it (sets state while rendering: %s)', (sets) => {
    for (const Component of [Makes, AsksOnce]) {
      tokens.c = 'of c';
      const made: string[] = [];
      const show = (url: string) => <Component kind={kind} url={url} made={made} sets={sets} />;
      const { rerender } = render(show('a'));
      rerender(show('b'));
      rerender(show('b'));
      rerender(show('c'));
      rerender(show('c'));
      expect(made).toEqual(['a', 'b', 'c']);
      act(() => void (tokens.c = 'new'));
      expect(text()).toBe('new');
      cleanup();
    }
  });
});

// R-1: each retry got another client, so the hook found nothing that it had kept, and threw a new promise without end.
describe.each([
  ['callable', Throws],
  ['plain', Throws],
  ['callable', GivesToThrown],
  ['plain', GivesToThrown],
] as const)('R-1: a hook that throws a promise that it keeps for its client (%s, %o)', (kind, Component) => {
  beforeEach(() => void Object.assign(tokens, { a: 'of a', b: 'of b', c: 'of c' }));
  const setup = (strict = false) => {
    const made: string[] = [];
    const kept: Kept = new Map();
    const show = (...urls: string[]) => {
      const all = urls.map((url) => (
        <Suspense key={url} fallback={<i>waiting</i>}>
          <Component kind={kind} url={url} kept={kept} made={made} />
        </Suspense>
      ));
      return strict ? <StrictMode>{all}</StrictMode> : <>{all}</>;
    };
    return { made, kept, show };
  };
  const shown = (view: ReturnType<typeof render>) => {
    expect(view.container.querySelector('i')).toBeNull();
    return Array.from(view.container.querySelectorAll('p'), (p) => p.textContent);
  };

  test.each([false, true])('comes back when the component suspends as it mounts (StrictMode: %s)', async (strict) => {
    const { made, show } = setup(strict);
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(show('b'))));
    await answered();
    expect(shown(view)).toEqual(['of b']);
    expect(made).toEqual(['b']);
    // It follows what its client read.
    await act(async () => void (tokens.b = 'new'));
    await answered();
    expect(shown(view)).toEqual(['new']);
  });

  test('comes back when state that the client reads changes', async () => {
    const { made, show } = setup();
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(show('a'))));
    await act(async () => view.rerender(show('b')));
    await answered();
    for (const token of ['new', 'newer']) {
      made.length = 0;
      await act(async () => void (tokens.b = token));
      await answered();
      expect(shown(view)).toEqual([token]);
      expect(made).toEqual(['b']);
    }
  });

  test('gets another client when that state changes while it waits', async () => {
    const { made, kept, show } = setup();
    let view!: ReturnType<typeof render>;
    act(() => void (view = render(show('b'))));
    expect(view.container.querySelector('i')).not.toBeNull();
    act(() => void (tokens.b = 'new'));
    await answered();
    await answered();
    expect(shown(view)).toEqual(['new']);
    // What was asked for with the old token is not shown for the new one.
    expect(made).toEqual(['b', 'b']);
    expect(kept.size).toBe(2);
  });

  test('two that mount together ask once each, and do not follow what the other one read', async () => {
    const { made, kept, show } = setup();
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(show('b', 'c'))));
    await answered();
    expect(shown(view)).toEqual(['of b', 'of c']);
    expect([...made].sort()).toEqual(['b', 'c']);
    const before = kept.size;
    await act(async () => void (tokens.c = 'new'));
    await answered();
    expect(shown(view)).toEqual(['of b', 'new']);
    // Only the one that read it got another client. Where a child that the plugin did not rewrite makes the call,
    // nothing says whose client it is, so both follow it until their next render.
    const again = Component === Throws ? 0 : 1;
    expect(made.filter((url) => url === 'b')).toHaveLength(1 + again);
    expect(kept.size).toBe(before + 1 + again);
    // And then no longer.
    await act(async () => void (tokens.c = 'newer'));
    await answered();
    expect(made.filter((url) => url === 'b')).toHaveLength(1 + again);
    await act(async () => void (tokens.b = 'new too'));
    await answered();
    expect(shown(view)).toEqual(['new too', 'newer']);
  });

  test('a mount that is thrown away leaves nothing followed', async () => {
    const { show } = setup();
    let view!: ReturnType<typeof render>;
    act(() => void (view = render(show('b'))));
    await act(async () => view.rerender(show('a')));
    await answered();
    let renders = 0;
    view.rerender(<Profiler id="p" onRender={() => void renders++}>{show('a')}</Profiler>);
    await answered();
    renders = 0;
    act(() => void (tokens.b = 'unseen'));
    expect(renders).toBe(0);
  });
});

// C-8: development warns that the component "read `team` of shared state while rendering, but it does not follow
// that state". Only the source of the resource reads it, and the component does update.
describe('C-8: a component that reads a resource through a selector', () => {
  // The first test here: the warning comes once for each state and key.
  test('gets no warning about the state that the source reads', async () => {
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

// C-15: what a selector gives was searched for state at every depth on each render, also what is `$state.raw` and
// did not change: 411 ms for each render beside 100,000 rows. React Compiler keeps what the selector gave.
describe('C-15: a `$state.raw` list behind a selector', () => {
  test('a render does not go through one that did not change', () => {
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

  test('one that is replaced, and state that is put into one, are seen', () => {
    const list: object[] = [{ id: 1 }];
    setRows(list);
    const { rerender } = render(<RowCount again={0} />);
    act(() => setRows([{ id: 1 }, holder]));
    expect(text()).toBe('2');
    act(() => setRows(list));
    rerender(<RowCount again={1} />);
    expect(text()).toBe('1');
  });

  describe('an object with large data in it', () => {
    /** Two rows that say when they are looked into. */
    const counted = () => {
      const count = { looked: 0 };
      const row = () => new Proxy({ id: 1 }, { ownKeys: (target) => (count.looked++, Reflect.ownKeys(target)) });
      return { count, row };
    };

    test('a render does not go through one of `$state.raw` that did not change', () => {
      const { count, row } = counted();
      setData({ rows: [row()], byId: { a: row() } });
      const { rerender } = render(<DataShown again={0} plain={false} />);
      count.looked = 0;
      rerender(<DataShown again={1} plain={false} />);
      expect(count.looked).toBe(0);
      act(() => setData({ rows: [], byId: {}, user: holder }));
      expect(text()).toBe('0 0');
    });

    test('nor through the lists in one that is in no state', () => {
      const { count, row } = counted();
      plainData.rows = [row(), { deep: [row()] }];
      const { rerender } = render(<DataShown again={0} plain />);
      count.looked = 0;
      rerender(<DataShown again={1} plain />);
      expect(count.looked).toBe(0);
    });

    test.skipIf(inject('compiler'))('state that is put beside or into such a list is seen', () => {
      plainData.rows = [{ id: 1 }];
      const { rerender } = render(<DataShown again={0} plain />);
      plainData.user = holder;
      rerender(<DataShown again={1} plain />);
      expect(text()).toBe('1 0');
      act(() => void (holder.count = 1));
      expect(text()).toBe('1 1');
      delete plainData.user;
      plainData.rows.push(holder);
      rerender(<DataShown again={2} plain />);
      warn.mockClear();
      act(() => void (holder.count = 0));
      expect(text()).toBe('2 none');
      expect(warn).not.toHaveBeenCalled();
    });
  });

  // React Compiler keeps the whole result for as long as nothing changes that the function read.
  test.skipIf(inject('compiler'))('state that is put into an object that a function gives is seen', () => {
    const { rerender } = render(<ConfigUser again={0} />);
    expect(text()).toBe('none');
    config.user = holder;
    rerender(<ConfigUser again={1} />);
    expect(text()).toBe('0');
    act(() => void (holder.count = 1));
    expect(text()).toBe('1');
    act(() => void (holder.count = 0));
    config.user = null;
  });

  // Any family in the app had each row of a new list looked into for one, on each render.
  test('a row that stays is not looked into for a family again', () => {
    let looked = 0;
    const count = { ownKeys: (target: object) => (looked++, Reflect.ownKeys(target)) };
    kept.push(new Proxy({ id: 1 }, count));
    const { rerender } = render(<KeptCount again={0} />);
    looked = 0;
    rerender(<KeptCount again={1} />);
    // Once, for state: a new list may hold some.
    expect(looked).toBeLessThanOrEqual(1);
    expect(text()).toBe('1');
  });
});

// U-7 and D-15: every object that a component with state imports is asked for the symbol of re-runes. Vitest's
// stand-in for a CSS module makes text of any key ("Cannot convert a Symbol value to a string"), and the one for a
// mocked module throws for an export that it does not have.
describe('U-7, D-15: a component that reads state', () => {
  test('renders', () => {
    render(<Unstyled />);
    expect(text()).toBe('0');
  });

  test('renders with an imported object that takes no symbol as a key', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Styled />);
    expect(text()).toBe('0');
  });

  test.each([
    ['throws for what it does not have', <Mocked />],
    ['has something for every key', <Stubbed />],
  ])('renders with an imported object that %s', (_, element) => {
    render(element);
    expect(text()).toBe('0');
  });
});

// U-22: a client with a cache hears that an answer is old while nothing shows the resource, and could say so only
// in its `follow`, which starts after the first render. So that render had the old answer as a settled one.
describe('U-22: an answer that its client dropped while nothing read the resource', () => {
  test('is asked for again, of a client that has only `follow`', async () => {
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
    expect(log.at(-1)).toBe('thing:2');
  });

  /** An answer that came a second ago, and no reader. */
  async function left() {
    toldThing.clear();
    Object.assign(teller, { answer: 1, sent: 0, droppedAt: 0 });
    vi.useFakeTimers({ toFake: ['Date'] });
    render(<ToldShown log={[]} />);
    await answered();
    cleanup();
    await answered();
    vi.setSystemTime(Date.now() + 1000);
    teller.answer = 2;
  }
  const drop = () => void (teller.droppedAt = Date.now() - 1);
  afterEach(() => void vi.useRealTimers());

  test.each([
    ['', false],
    [' in StrictMode', true],
  ])('is shown as loading from the first render%s, and asked for once', async (_, strict) => {
    await left();
    drop();
    const log: string[] = [];
    const shown = <ToldShown log={log} />;
    render(strict ? <StrictMode>{shown}</StrictMode> : shown);
    await answered();
    expect(log[0]).toBe('thing:1 loading');
    expect(log).not.toContain('thing:1');
    expect(log.at(-1)).toBe('thing:2');
    expect(teller.sent).toBe(2);
  });

  test('is settled when it was not dropped', async () => {
    await left();
    const log: string[] = [];
    render(<ToldShown log={log} />);
    await answered();
    expect(new Set(log)).toEqual(new Set(['thing:1']));
    expect(teller.sent).toBe(1);
  });

  test('a render that was before the drop is told of it at the commit', async () => {
    await left();
    const log: string[] = [];
    render(<ToldShown log={log} onLayout={drop} />);
    expect(log[0]).toBe('thing:1');
    expect(text()).toBe('1 loading');
    await answered();
    expect(text()).toBe('2');
    expect(teller.sent).toBe(2);
  });
});
