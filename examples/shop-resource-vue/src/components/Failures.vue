<script setup lang="ts">
import { dismiss, failures } from '../shop/failures.rune';
</script>

<template>
  <p v-if="failures.message" role="alert">{{ failures.message }} <button @click="dismiss()">Dismiss</button></p>
</template>
