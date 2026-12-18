<script setup lang="ts">
import { $derived, $state } from '@re-runes/vue';
import FormTextField from './FormTextField.vue';

const profile = $state({ first: '', last: '' });
const full = $derived(`${profile.first} ${profile.last}`.trim());
</script>

<template>
  <FormTextField v-model="profile.first" label="First" />
  <FormTextField v-model="profile.last" label="Last" :error="profile.last ? undefined : 'Required'" />
  <output>{{ full }}</output>
</template>
