// State of a module that loaded at start-up, before any request.
import { $state } from '@re-runes/vue';
import { ReactiveMap } from '@re-runes/vue/reactivity';

export const startup = $state({ n: 0 });
export const startupMap = new ReactiveMap<string, number>();
