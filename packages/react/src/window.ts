// Passes on `@re-runes/core/reactivity/window`, as `@re-runes/react/reactivity/window`. The call below is why
// package.json lists this entry under `sideEffects`.
import { serverRenderCheck } from './react/request';

serverRenderCheck();

export {
  devicePixelRatio,
  innerHeight,
  innerWidth,
  online,
  outerHeight,
  outerWidth,
  screenLeft,
  screenTop,
  scrollX,
  scrollY,
} from '@re-runes/core/reactivity/window';
