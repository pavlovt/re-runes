<script setup lang="ts">
import type { LoginForm } from './forms.rune';

defineProps<{ form: LoginForm }>();
</script>

<template>
  <input aria-label="email" v-model="form.email" @blur="form.touched = true" />
  <input aria-label="password" type="password" v-model="form.password" @blur="form.touched = true" />
  <p v-if="form.touched && form.emailError" role="alert">{{ form.emailError }}</p>
  <button :disabled="!form.valid">Log in</button>
</template>
