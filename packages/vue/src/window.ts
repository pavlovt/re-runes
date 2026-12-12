// Values of `window` that runes follow, as in `svelte/reactivity/window`. Each is
// `undefined` on the server and while hydrating.
import { snapshot } from '@re-runes/core';
import * as core from '@re-runes/core/reactivity/window';
import { bridged } from './bridge';

const follow = <T extends { current: unknown }>(value: T): T =>
  bridged(value, () => snapshot(value.current), (key) => key !== 'current');

export const innerWidth = follow(core.innerWidth);
export const innerHeight = follow(core.innerHeight);
export const outerWidth = follow(core.outerWidth);
export const outerHeight = follow(core.outerHeight);
export const scrollX = follow(core.scrollX);
export const scrollY = follow(core.scrollY);
export const screenLeft = follow(core.screenLeft);
export const screenTop = follow(core.screenTop);
export const online = follow(core.online);
export const devicePixelRatio = follow(core.devicePixelRatio);
