<script setup lang="ts">
import { $effect, $state } from '@re-runes/vue';

const props = defineProps<{ taken: (name: string) => Promise<boolean> }>();

let name = $state('');
let status = $state<'idle' | 'checking' | 'taken' | 'free'>('idle');

$effect(() => {
  const value = name;
  if (!value) {
    status = 'idle';
    return;
  }
  status = 'checking';
  let current = true;
  const timer = setTimeout(async () => {
    const isTaken = await props.taken(value);
    if (current) status = isTaken ? 'taken' : 'free';
  }, 300);
  return () => {
    current = false;
    clearTimeout(timer);
  };
});
</script>

<template>
  <input aria-label="username" v-model="name" />
  <output>{{ status }}</output>
</template>
