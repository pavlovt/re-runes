// `@re-runes/core/runes/reactivity/window`: the values of the window, for a rune file that is written
// once. See runes.ts.
import type * as real from './window';
import { refusedObject } from './refused';

export const innerWidth = /* @__PURE__ */ refusedObject<typeof real.innerWidth>('innerWidth');
export const innerHeight = /* @__PURE__ */ refusedObject<typeof real.innerHeight>('innerHeight');
export const outerWidth = /* @__PURE__ */ refusedObject<typeof real.outerWidth>('outerWidth');
export const outerHeight = /* @__PURE__ */ refusedObject<typeof real.outerHeight>('outerHeight');
export const scrollX = /* @__PURE__ */ refusedObject<typeof real.scrollX>('scrollX');
export const scrollY = /* @__PURE__ */ refusedObject<typeof real.scrollY>('scrollY');
export const screenLeft = /* @__PURE__ */ refusedObject<typeof real.screenLeft>('screenLeft');
export const screenTop = /* @__PURE__ */ refusedObject<typeof real.screenTop>('screenTop');
export const online = /* @__PURE__ */ refusedObject<typeof real.online>('online');
export const devicePixelRatio = /* @__PURE__ */ refusedObject<typeof real.devicePixelRatio>('devicePixelRatio');
