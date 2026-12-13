// Whether the component that is rendering is being hydrated. Values from the
// browser then give what the server gave, so that the HTML matches, and the real
// ones once something listens to them.

// Read dynamically so tests that stub `document` still exercise hydration.
const onServer = () => typeof document === 'undefined';

let hydrating = false;
let hydratingCheck: (hydrating: boolean) => boolean = (value) => value;

/** Lets the React layer gate hydration on an active client render. */
export function setHydratingCheck(check: (hydrating: boolean) => boolean): void {
  hydratingCheck = check;
}

/** Set by the React layer: React asks for the server snapshot only while hydrating. */
export function setHydrating(value: boolean): void {
  if (!onServer()) hydrating = value;
}

export function isHydrating(): boolean {
  return !onServer() && hydratingCheck(hydrating);
}
