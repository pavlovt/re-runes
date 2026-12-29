// `resourceGroup`: several resources that a write makes old together.

import { batch } from './graph';
import type { Resource } from './resource';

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
export const nextWrite = (): number => ++writes;
/** Every write that has begun so far has this number or a lower one. */
export const lastWrite = (): number => writes;

/** `set()` with the number of a write: not for apps, which call `begin()`. */
export const WRITE = Symbol('re-runes.write');

/** What a group does with a member. */
interface Member {
  invalidate(): Promise<void>;
  clear(): void;
}

/** How a resource joins a group: not for apps, which give the `groups` option. */
export const JOIN = Symbol('re-runes.join');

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

  constructor(name: string) {
    this.name = name;
  }

  [JOIN](member: Member): void {
    const ref = new WeakRef(member);
    this.#members.add(ref);
    this.#gone.register(member, ref);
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
      set: (resource, value, ...[options]) => !isCleared() && resource[WRITE](write, value, options as { for: any } | undefined),
    };
  }

  /** `clear()` of each member, for data of a visitor who goes. */
  clear(): void {
    // On a server the group is shared by every request, and one must not refuse the writes of another.
    if (typeof document !== 'undefined') this.#cleared = lastWrite();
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
export function resourceGroup(name: string): ResourceGroup {
  return new ResourceGroup(name);
}
