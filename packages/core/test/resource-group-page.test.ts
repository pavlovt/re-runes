// A group that is cleared when the page is restored, and with the groups of the other tabs. A tab here is a group with
// the same `tabs`: a BroadcastChannel, which is Node's own, does not tell apart who has made its other ends.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect } from '../src/graph';
import { resource, resourceGroup, type ResourceGroup } from '../src/reactivity';

type Listener = (event: { persisted: boolean }) => void;
const listeners = { pageshow: new Set<Listener>(), pagehide: new Set<Listener>() };
const fire = (type: 'pageshow' | 'pagehide', persisted: boolean) => [...listeners[type]].forEach((fn) => fn({ persisted }));
const count = () => listeners.pageshow.size + listeners.pagehide.size;

const real = globalThis.BroadcastChannel;
/** Every message that a group has sent, and the channels that are open. */
let sent: string[] = [];
let open = 0;
class Channel extends real {
  constructor(name: string) {
    super(name);
    open++;
  }
  override postMessage(message: unknown): void {
    sent.push(this.name);
    super.postMessage(message);
  }
  override close(): void {
    open--;
    super.close();
  }
}

/** Long enough for a message to arrive, and for an answer to it. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

/** Resources of a visitor, as one tab has them. */
function tab(group: ResourceGroup) {
  let asked = 0;
  const cart = resource(async () => ++asked, { staleTime: Infinity, groups: [group] });
  cart.set(0);
  return { group, cart, asked: () => asked };
}

const groups: ResourceGroup[] = [];
/** Held until the test ends, so that the garbage collector stops none early. */
const group = (...args: Parameters<typeof resourceGroup>) => {
  const made = resourceGroup(...args);
  groups.push(made);
  return made;
};

beforeEach(() => {
  sent = [];
  vi.stubGlobal('document', {});
  vi.stubGlobal('window', {
    addEventListener: (type: 'pageshow' | 'pagehide', fn: Listener) => listeners[type].add(fn),
    removeEventListener: (type: 'pageshow' | 'pagehide', fn: Listener) => listeners[type].delete(fn),
  });
  vi.stubGlobal('BroadcastChannel', Channel);
});
afterEach(() => {
  fire('pagehide', false);
  groups.length = 0;
  listeners.pageshow.clear();
  listeners.pagehide.clear();
  vi.unstubAllGlobals();
});

describe('clearOnRestore', () => {
  test('clears when the page comes from the back/forward cache, and not when it is loaded', async () => {
    const { group: visitor, cart } = tab(group('visitor', { clearOnRestore: true }));
    const write = visitor.begin();
    fire('pageshow', false);
    expect([cart.current, write.cleared]).toEqual([0, false]);
    fire('pagehide', true);
    expect(cart.current).toBe(0);
    fire('pageshow', true);
    expect([cart.current, write.cleared]).toEqual([undefined, true]);
    expect(open).toBe(0);
  });

  test('what is on the screen is asked for again', async () => {
    const { cart, asked } = tab(group('visitor', { clearOnRestore: true }));
    const stop = effect(() => void cart.current);
    fire('pageshow', true);
    expect([cart.current, cart.loading]).toEqual([undefined, true]);
    await settle();
    expect([cart.current, asked()]).toEqual([1, 1]);
    stop();
  });

  test('is off by default, and then nothing is listened to', () => {
    const { cart } = tab(group('visitor'));
    tab(group('other', { clearOnRestore: false }));
    expect([count(), open]).toEqual([0, 0]);
    fire('pageshow', true);
    expect(cart.current).toBe(0);
  });
});

describe('tabs', () => {
  test('clear() reaches the groups with the same name in `tabs`, and comes back from none', async () => {
    const [one, two, three] = [1, 2, 3].map(() => tab(group('visitor', { tabs: 'shop/visitor' })));
    const other = tab(group('visitor', { tabs: 'blog/visitor' }));
    const alone = tab(group('visitor'));
    const write = two!.group.begin();
    one!.group.clear();
    await settle();
    await settle();
    expect([one, two, three].map((each) => each!.cart.current)).toEqual([undefined, undefined, undefined]);
    expect([other.cart.current, alone.cart.current]).toEqual([0, 0]);
    // The write that was under way in the other tab was sent by the visitor who left.
    expect(write.set(two!.cart, 9)).toBe(false);
    // One message for one clear(): who hears it does not tell it again.
    expect(sent).toEqual(['re-runes:clear:shop/visitor']);
  });

  test('two tabs that clear at the same time end there', async () => {
    const [one, two] = [1, 2].map(() => tab(group('visitor', { tabs: 'shop/visitor' })));
    one!.group.clear();
    two!.group.clear();
    await settle();
    await settle();
    expect(sent).toHaveLength(2);
  });

  test('invalidate() and clear() of a member stay in this tab', async () => {
    const [one, two] = [1, 2].map(() => tab(group('visitor', { tabs: 'shop/visitor' })));
    void one!.group.invalidate();
    one!.cart.clear();
    await settle();
    expect([sent, two!.cart.current]).toEqual([[], 0]);
  });

  test('a page in the back/forward cache has no open channel, and is cleared when it is restored', async () => {
    const one = tab(group('visitor', { tabs: 'shop/visitor' }));
    expect(open).toBe(1);
    fire('pagehide', true);
    expect(open).toBe(0);
    fire('pageshow', true);
    expect([open, one.cart.current]).toEqual([1, undefined]);
    // The restored page alone was old: the others are not told.
    expect(sent).toEqual([]);
    fire('pageshow', false);
    expect(open).toBe(1);
    const two = tab(group('visitor', { tabs: 'shop/visitor' }));
    one.group.clear();
    await settle();
    expect(two.cart.current).toBeUndefined();
  });

  test('tells the others also after a member that fails', async () => {
    const [one, two] = [1, 2].map(() => tab(group('visitor', { tabs: 'shop/visitor' })));
    vi.spyOn(one!.cart, 'clear').mockImplementation(() => {
      throw new Error('no');
    });
    expect(() => one!.group.clear()).toThrow('no');
    await settle();
    expect(two!.cart.current).toBeUndefined();
  });

  test('without BroadcastChannel, or where it is refused, this tab works alone', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const none = tab(group('visitor', { tabs: 'shop/visitor' }));
    none.group.clear();
    expect(none.cart.current).toBeUndefined();
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor() {
          throw new DOMException('no', 'SecurityError');
        }
      },
    );
    const refused = tab(group('visitor', { tabs: 'shop/visitor' }));
    refused.group.clear();
    expect(refused.cart.current).toBeUndefined();
  });

  test('refuses what is no name', () => {
    expect(() => group('visitor', { tabs: true as unknown as string })).toThrow("tabs: 'my-app/visitor'");
    expect(() => group('visitor', { tabs: '' })).toThrow('visitor');
  });
});

test('on a server nothing is listened to and nothing is sent', () => {
  vi.stubGlobal('document', undefined);
  const { group: visitor } = tab(group('visitor', { clearOnRestore: true, tabs: 'shop/visitor' }));
  visitor.clear();
  expect([count(), open, sent]).toEqual([0, 0, []]);
});

describe('memory', () => {
  const collected = (ref: WeakRef<object>) =>
    vi.waitFor(() => {
      (globalThis as { gc?: () => void }).gc!();
      expect(ref.deref() === undefined).toBe(true);
    });

  test('a group that nothing holds stops listening', async () => {
    const made = (() => new WeakRef(resourceGroup('visitor', { tabs: 'shop/visitor' })))();
    expect([count(), open]).toEqual([2, 1]);
    await collected(made);
    await vi.waitFor(() => expect([count(), open]).toEqual([0, 0]));
  });

  test('a group that only its members know listens while there is one', async () => {
    let member: ReturnType<typeof tab>['cart'] | undefined = (() => tab(resourceGroup('visitor', { clearOnRestore: true })).cart)();
    for (let i = 0; i < 5; i++) {
      (globalThis as { gc?: () => void }).gc!();
      await settle();
    }
    expect(count()).toBe(2);
    fire('pageshow', true);
    expect(member.current).toBeUndefined();
    member = undefined;
    await vi.waitFor(() => {
      (globalThis as { gc?: () => void }).gc!();
      expect(count()).toBe(0);
    });
  });
});
