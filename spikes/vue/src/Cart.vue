<script setup lang="ts">
import { cart, add, stats } from './cart.rune';
</script>
<template>
  <button id="add" @click="add({ name: 'x', price: 3 })">Add {{ cart.total }} ({{ cart.items.length }}) added={{ stats.added }}</button>
  <button id="pushdirect" @click="cart.items.push({ name: 'y', price: 1 })">push</button>
</template>
