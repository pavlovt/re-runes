// Whether the component that is rendering is being hydrated. Values from the
// browser then give what the server gave, so that the HTML matches, and the real
// ones once something listens to them.

let hydrating = false;

/** Set by the React layer: React asks for the server snapshot only while hydrating. */
export function setHydrating(value: boolean): void {
  hydrating = value;
}

export function isHydrating(): boolean {
  return hydrating;
}
