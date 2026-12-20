// A module that first loads while a request renders, and whose body writes the state of start-up.
import { $state } from '@re-runes/vue';
import { attempt } from './matrix-log';
import { startup, startupMap } from './matrix-startup.rune';

export const own = $state({ n: 0 });
attempt('body: start-up state', () => startup.n++);
attempt('body: start-up ReactiveMap', () => startupMap.set('a', 1));
attempt('body: own state', () => own.n++);
