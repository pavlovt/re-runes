<script setup lang="ts">
const { label, n = 1 } = defineProps<{ label: string; n?: number }>();
const shout = $derived(label.toUpperCase() + n);
let clicks = $state(0);
$effect(() => { (globalThis as any).__effectRuns = ((globalThis as any).__effectRuns ?? 0) + 1; });
</script>
<template><b id="props">{{ shout }} {{ clicks }}</b></template>
