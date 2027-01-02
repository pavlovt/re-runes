// `resourceGroup`: several resources that a write makes old together.

import { batch } from './graph';
import type { Resource } from './resource';
import { onServer } from './server';

/** How a write names its source value: needed with a source, which may have moved since the request was sent. */
export type ResourceWriteFor<Source> = [Source] extends [never]
  ? []
  : unknown extends Source
    ? [options?: { for: Source }]
    : [options: { for: Source }];

/** What `begin()` of a resource gives: the place of one write among the others. */
export interface ResourceWrite<T, Source = unknown> {
  /** The resource was cleared since `begin()`: the answer belongs to a visitor who has gone. */
  readonly cleared: boolean;
  /**
   * `set()` of the resource. It writes nothing and gives `false` if a write that began later has
   * written this source value, or if the resource was cleared since `begin()`.
   */
  set(value: T, ...options: ResourceWriteFor<Source>): boolean;
}

/** What `begin()` of a group gives: the place of one write that several resources show. */
export interface ResourceGroupWrite {
  /** The group was cleared since `begin()`: the answer belongs to a visitor who has gone. */
  readonly cleared: boolean;
  /**
   * `set()` of `resource`. It writes nothing and gives `false` if a write that began later has
   * written this source value of it, or if the group or the resource was cleared since `begin()`.
   */
  set<T, Source>(resource: Resource<T, any, Source>, value: NoInfer<T>, ...options: ResourceWriteFor<Source>): boolean;
}

/** One count for all writes, so that one of a group and one of a resource can be compared. */
let writes = 0;
/** Says whose count a number is of: another copy of this package has its own. */
export const COUNT = {};
export const nextWrite = (): number => ++writes;
/** Every write that has begun so far has this number or a lower one. */
export const lastWrite = (): number => writes;

/** What a group does with a member. */
interface Member {
  invalidate(): Promise<void>;
  clear(): void;
}

export interface ResourceGroupOptions {
  /**
   * `clear()` when the browser shows the page again from its back/forward cache. Such a page comes
   * back with its memory of then, and the user may have signed out since. Default `false`.
   */
  clearOnRestore?: boolean;
  /**
   * Passes `clear()` on to the groups that have the same name here, in the other tabs of this
   * origin, and theirs to this one. Every app of the origin hears the name, so begin it with that of
   * your app: `'shop/visitor'`. A page in the back/forward cache hears nothing, so it is cleared
   * when it is restored, as with `clearOnRestore`.
   */
  tabs?: string;
  /**
   * Called for each request of a resource of the group that failed, with what it threw and the name of the
   * resource: one place for a message, a log or a sign-out. It is not called for a request that was replaced or given
   * up, and never on a server, where a loader has `load({ throw: true })`. `error` of the resource is set before it.
   * What it throws is reported with `console.error`.
   */
  onError?: (error: unknown, name: string) => void;
}

/** The groups of a resource: one that only its members know must live as long as they do, to hear. */
const joined = new WeakMap<Member, ResourceGroup[]>();

/** Stops the listeners of a group that nothing holds any more. */
const unheard = /* @__PURE__ */ new FinalizationRegistry<() => void>((stop) => stop());

/**
 * Listens for a group, and gives what tells the other tabs. It holds the group weakly. The channel
 * is closed while the page is in the back/forward cache, since a browser may refuse to keep a page
 * with an open one.
 */
function listen(group: ResourceGroup, clear: (group: ResourceGroup) => void, tabs: string | undefined): () => void {
  const ref = new WeakRef(group);
  const heard = () => {
    const live = ref.deref();
    if (live) clear(live);
  };
  let channel: BroadcastChannel | undefined;
  const open = () => {
    if (tabs === undefined || channel || typeof BroadcastChannel === 'undefined') return;
    try {
      channel = new BroadcastChannel(`re-runes:clear:${tabs}`);
    } catch {
      // A page that may not store anything, such as one in a sandboxed frame.
      return;
    }
    // Node's keeps the process alive, which a test with a DOM would wait for.
    (channel as { unref?: () => void }).unref?.();
    channel.onmessage = heard;
  };
  const close = () => {
    channel?.close();
    channel = undefined;
  };
  const shown = (event: PageTransitionEvent) => {
    open();
    if (event.persisted) heard();
  };
  window.addEventListener('pageshow', shown);
  window.addEventListener('pagehide', close);
  open();
  unheard.register(group, () => {
    close();
    window.removeEventListener('pageshow', shown);
    window.removeEventListener('pagehide', close);
  });
  return () => channel?.postMessage(0);
}

/**
 * Resources that are invalidated or cleared together, however many there are and wherever they
 * are made: each names its groups in the `groups` option. The members are held weakly, so one that
 * a component made goes with the component. On the server a group has no members: a group of a
 * module is shared by every request, and a resource belongs to one.
 */
export class ResourceGroup {
  /** For you to tell groups apart, in a debugger or a log. Two groups with one name are two groups. */
  readonly name: string;
  /** The writes that had begun when the group was last cleared. */
  #cleared = 0;
  readonly #members = new Set<WeakRef<Member>>();
  readonly #gone = new FinalizationRegistry<WeakRef<Member>>((ref) => this.#members.delete(ref));

  /** Tells the other tabs of a `clear()`. */
  readonly #tell: (() => void) | undefined;
  readonly #onError: ResourceGroupOptions['onError'];

  constructor(name: string, options?: ResourceGroupOptions) {
    this.name = name;
    this.#onError = options?.onError;
    const tabs = options?.tabs;
    if (tabs !== undefined && (typeof tabs !== 'string' || !tabs)) {
      throw new TypeError(
        `re-runes: the tabs option of the group "${name}" takes the name that the groups of the other tabs have, ` +
          "which every app of the origin hears: tabs: 'my-app/visitor'.",
      );
    }
    if ((options?.clearOnRestore || tabs) && typeof document !== 'undefined' && typeof window !== 'undefined') {
      this.#tell = listen(this, (group) => group.#clear(), tabs);
    }
  }

  /**
   * How a resource joins: not for apps, which give the `groups` option. A computed name (a symbol) would make
   * bundlers keep the class where nothing uses it.
   * @internal
   */
  _join(member: Member): void {
    const ref = new WeakRef(member);
    this.#members.add(ref);
    this.#gone.register(member, ref);
    if (this.#tell) joined.set(member, [...(joined.get(member) ?? []), this]);
  }

  /**
   * A request of the member `name` failed: not for apps.
   * @internal
   */
  _failed(error: unknown, name: string): void {
    try {
      this.#onError?.(error, name);
    } catch (failure) {
      console.error(`re-runes: onError of the group "${this.name}" threw.`, failure);
    }
  }

  /**
   * `invalidate()` of each member: every kept answer is stale, and what something reads now is
   * fetched again. The promise ends when all of those requests have, and never rejects.
   */
  invalidate(): Promise<void> {
    const requests: Promise<void>[] = [];
    this.#each((member) => void requests.push(member.invalidate()));
    return Promise.all(requests).then(() => {});
  }

  /**
   * Begins a write whose answer several resources show. Call it before the request, and
   * `set(resource, answer)` on what it gives after it: see `begin` of a resource. The resources need
   * not be members; what the group adds is that its `clear()` refuses the write everywhere.
   */
  begin(): ResourceGroupWrite {
    const write = nextWrite();
    const isCleared = () => write <= this.#cleared;
    return {
      get cleared() {
        return isCleared();
      },
      set: (resource, value, ...[options]) => !isCleared() && resource._write(COUNT, write, value, options as { for: any } | undefined),
    };
  }

  /** `clear()` of each member, for data of a visitor who goes. With `tabs`, in the other tabs too. */
  clear(): void {
    try {
      this.#clear();
    } finally {
      this.#tell?.();
    }
  }

  /** Without telling the other tabs, which would tell this one again. */
  #clear(): void {
    // On a server the group is shared by every request, and one must not refuse the writes of another.
    if (!onServer()) this.#cleared = lastWrite();
    this.#each((member) => member.clear());
  }

  /** Every member, also after one of them fails: a sign-out must not leave the rest. */
  #each(act: (member: Member) => void): void {
    let failure: { error: unknown } | undefined;
    batch(() => {
      for (const ref of [...this.#members]) {
        const member = ref.deref();
        if (!member) continue;
        try {
          act(member);
        } catch (error) {
          failure ??= { error };
        }
      }
    });
    if (failure) throw failure.error;
  }
}

/** Makes a group: `const visitor = resourceGroup('visitor')`, then `resource(…, { groups: [visitor] })`. */
export function resourceGroup(name: string, options?: ResourceGroupOptions): ResourceGroup {
  return new ResourceGroup(name, options);
}
