import { update as $$update, state as $$state, effectRoot as $$effectRoot, effect as $$effect, assertNotRendering as $$assertNotRendering, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from "@re-runes/react/internal";
$$moduleStart();
const count = $$state(0);
export const stop = $$effectRoot(() => {
  $$effect(() => {
    console.log(count.get());
  });
  $$effect(() => console.log('before', count.get()));
  return () => console.log('stopped');
});
export function createTimer(ms: number) {
  $$assertNotRendering("createTimer");
  const ticks = $$state(0);
  $$effect(() => {
    const id = setInterval(() => $$update(ticks, 1), ms);
    return () => clearInterval(id);
  });
  return {
    get ticks() {
      return ticks.get();
    }
  };
}
export function add() {
  $$update(count, 1);
}
$$moduleEnd();
