<script setup lang="ts">
import { $derived, $state } from '@re-runes/vue';

const emit = defineEmits<{ submit: [values: ReturnType<typeof initial>] }>();

const initial = () => ({ name: '', email: '', plan: 'free', seats: 1, agree: false, notes: '', color: 'red' });

let form = $state(initial());
// Which fields were visited: a message is not shown for a field nobody has touched yet.
const touched = $state<Record<string, boolean>>({});

const errors = $derived({
  name: form.name ? '' : 'Name is required',
  email: /^\S+@\S+\.\S+$/.test(form.email) ? '' : 'Enter an email address',
  agree: form.agree ? '' : 'Accept the terms',
});
const valid = $derived(Object.values(errors).every((message) => !message));

function submit() {
  if (!valid) return;
  // A plain copy, to send or to keep.
  emit('submit', $state.snapshot(form));
  form = initial();
  for (const key of Object.keys(touched)) delete touched[key];
}
</script>

<template>
  <form @submit.prevent="submit" @reset.prevent="form = initial()">
    <input aria-label="name" v-model.trim="form.name" @blur="touched.name = true" />
    <p v-if="touched.name && errors.name" role="alert">{{ errors.name }}</p>

    <input aria-label="email" type="email" v-model="form.email" @blur="touched.email = true" />
    <p v-if="touched.email && errors.email" role="alert">{{ errors.email }}</p>

    <select aria-label="plan" v-model="form.plan">
      <option value="free">Free</option>
      <option value="team">Team</option>
    </select>

    <input aria-label="seats" type="number" min="1" v-model.number="form.seats" />

    <textarea aria-label="notes" v-model="form.notes"></textarea>

    <label><input type="radio" value="red" v-model="form.color" /> red</label>
    <label><input type="radio" value="green" v-model="form.color" /> green</label>

    <label><input type="checkbox" v-model="form.agree" /> I agree</label>

    <button type="submit" :disabled="!valid">Sign up</button>
    <button type="reset">Clear</button>
  </form>
</template>
