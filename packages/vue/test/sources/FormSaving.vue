<script setup lang="ts">
import { $state } from '@re-runes/vue';

const props = defineProps<{ save: (name: string) => Promise<void> }>();

let name = $state('');
let status = $state<'idle' | 'saving' | 'saved' | 'failed'>('idle');

async function submit() {
  status = 'saving';
  try {
    await props.save(name);
    status = 'saved';
  } catch {
    status = 'failed';
  }
}
</script>

<template>
  <form @submit.prevent="submit">
    <input aria-label="name" v-model="name" :disabled="status === 'saving'" />
    <button :disabled="status === 'saving'">{{ status === 'saving' ? 'Saving…' : 'Save' }}</button>
    <output>{{ status }}</output>
  </form>
</template>
