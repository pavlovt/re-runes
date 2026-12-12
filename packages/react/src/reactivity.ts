// Passes on `@re-runes/core/reactivity`, as `@re-runes/react/reactivity`. The call below is why
// package.json lists this entry under `sideEffects`.
import { serverRenderCheck } from './react/request';

serverRenderCheck();

export * from '@re-runes/core/reactivity';
