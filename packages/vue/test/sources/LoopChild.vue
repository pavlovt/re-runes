<script setup lang="ts">
import { outcomes } from './loop-store.rune';

const props = defineProps<{ item: { n: number } }>();
try {
  props.item.n++;
  outcomes.push('allowed');
} catch (error) {
  outcomes.push(/module-level state was changed/.test((error as Error).message) ? 'refused' : 'error');
}
</script>

<template><i>{{ item.n }}</i></template>
