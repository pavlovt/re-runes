// Passes on `@re-runes/core/devtools`, as `@re-runes/react/devtools`. The call below is why
// package.json lists this entry under `sideEffects`.
import { serverRenderCheck } from './react/request';

serverRenderCheck();

export { devtools, type DevtoolsOptions } from '@re-runes/core/devtools';
