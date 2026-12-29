// No rune, so the transform has nothing to do but the name of the package.
import { resource } from '@re-runes/core/runes/reactivity';
import { count } from './runes-state.rune.js';

export const makeList = () => resource(async () => [count.n]);
