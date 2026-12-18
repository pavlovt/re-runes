<script setup lang="ts">
import { entryState } from '@re-runes/vue/reactivity';

const note = entryState('note', '');
defineExpose({ note });
</script>
<template>
  <textarea id="note" v-model="note.current"></textarea>
  <p id="shown">{{ note.current }}</p>
</template>
