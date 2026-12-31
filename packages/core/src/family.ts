// Which objects are families of `keyed`. In a file of its own, so that an app that uses none gets no resource with it.
// Two copies of the package do not know each other's, as with all state ("Two copies of a package" in DESIGN.md).

const families = new WeakSet<object>();
let made = 0;

/** Notes what `keyed` made. */
export function markFamily<T extends object>(family: T): T {
  families.add(family);
  made++;
  return family;
}

export const isFamily = (value: object): boolean => families.has(value);

/** How many there have been: with none there is nothing to look for, and a new one may be in an object that was looked into. */
export const familiesMade = (): number => made;
