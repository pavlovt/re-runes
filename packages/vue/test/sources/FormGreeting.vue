<script setup lang="ts">
import { $state } from '@re-runes/vue';

let name = $state('');
</script>

<template>
  <label>Name <input v-model="name" /></label>
  <output>Hello, {{ name || 'stranger' }}</output>
</template>
