<script setup lang="ts">
import { $state, $derived } from '@re-runes/vue';
const props = defineProps<{ label: string; modelValue: string }>();
const emit = defineEmits<{ 'update:modelValue': [string] }>();
let local = $state('');
const shout = $derived(props.modelValue.toUpperCase() + local);
</script>
<template>
  <label>{{ label }}<input id="field" :value="modelValue" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" /></label>
  <i id="shout">{{ shout }}</i>
</template>
