// `resourceGroup`: several resources that a write makes old together.

import { batch } from './graph';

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

  /** `clear()` of each member, for data of a visitor who goes. */
  clear(): void {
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
