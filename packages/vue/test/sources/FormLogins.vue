<script setup lang="ts">
import FormLoginFields from './FormLoginFields.vue';
import { LoginForm, login } from './forms.rune';

// One for this component only.
const own = new LoginForm();
</script>

<template>
  <section id="shared"><FormLoginFields :form="login" /><button type="button" @click="login.clear()">Clear</button></section>
  <output>{{ login.valid ? 'ready' : 'incomplete' }}</output>
  <section id="own"><FormLoginFields :form="own" /></section>
</template>
