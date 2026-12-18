<script setup lang="ts">
import { $derived } from '@re-runes/vue';

defineProps<{ label: string; error?: string }>();
const model = defineModel<string>({ required: true });
const length = $derived(model.value.length);
</script>

<template>
  <div>
    <label>{{ label }} <input v-model="model" :aria-invalid="Boolean(error)" /></label>
    <small>{{ length }}</small>
    <span v-if="error" role="alert">{{ error }}</span>
  </div>
</template>
