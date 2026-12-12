<script setup lang="ts">
import { cart } from './cart.rune';
import Props from './Props.vue';
let count = $state(1);
const double = $derived(count * 2);
cart.items.push({ name: 'req', price: 1 }); // a write during setup on the server
</script>
<template><p>{{ count }} {{ double }} {{ cart.items.length }}</p><Props label="hi" /></template>
