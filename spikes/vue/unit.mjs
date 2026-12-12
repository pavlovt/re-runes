import * as R from '@vue/reactivity';
import { watchEffect, nextTick, ref, effectScope } from 'vue';
console.log('pauseTracking/resetTracking public:', typeof R.pauseTracking, typeof R.resetTracking, '| startBatch/endBatch:', typeof R.startBatch, typeof R.endBatch);
// untrack via pauseTracking
const a = ref(0), b = ref(0); let runs = 0;
watchEffect(() => { runs++; a.value; R.pauseTracking(); try { b.value; } finally { R.resetTracking(); } }, { flush: 'sync' });
b.value++; const afterB = runs; a.value++;
console.log('untrack with pauseTracking: runs after b change =', afterB - 1, '(want 0); after a change =', runs - 1, '(want 1)');
// class made by the transform
import { transformScript } from './vue-runes.mjs';
const out = transformScript(`
export class Counter2 { n: number; constructor(n: number) { this.n = $state(n); } inc() { this.n++; } }
export class Sub extends Counter2 { m = $state(1); double = $derived(this.m * 2); }
export let bad = $state(1);
bad = 2;
`, { template: false });
console.log(out);
