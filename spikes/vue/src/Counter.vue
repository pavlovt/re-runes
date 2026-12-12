<script setup lang="ts">
let count = $state(0);
const double = $derived(count * 2);
let log: string[] = $state([]);
$effect(() => {
  document.title = `Count: ${count}`;
  log.push(`seen ${count}`);
  return () => {};
});
const label = $derived.by(() => (count % 2 ? 'odd' : 'even'));
</script>
<template>
  <button id="counter" @click="count++">{{ count }} / {{ double }} {{ label }}</button>
  <button id="reset" @click="count = 0">reset</button>
  <span id="log">{{ log.length }}</span>
</template>
