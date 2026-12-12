<script setup lang="ts">
import { $state, $derived, $effect } from '@re-runes/vue';
let count = $state(0);
const double = $derived(count * 2);
const log: string[] = $state([]);
$effect(() => {
  document.title = `Count: ${count}`;
  log.push(`seen ${count}`);
});
const label = $derived.by(() => (count % 2 ? 'odd' : 'even'));
</script>
<template>
  <button id="counter" @click="count++">{{ count }} / {{ double }} {{ label }}</button>
  <button id="reset" @click="count = 0">reset</button>
  <span id="log">{{ log.length }}</span>
</template>
