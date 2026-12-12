<script setup lang="ts">
import { $state, $derived, $effect } from '@re-runes/vue';
const { label, n = 1 } = defineProps<{ label: string; n?: number }>();
const shout = $derived(label.toUpperCase() + n);
let clicks = $state(0);
$effect(() => {
  (globalThis as any).__effectRuns = ((globalThis as any).__effectRuns ?? 0) + 1;
});
</script>
<template><b id="props" @click="clicks++">{{ shout }} {{ clicks }}</b></template>
