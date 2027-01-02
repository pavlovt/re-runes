<script setup lang="ts">
import { shop } from '../shop/instance.rune';

const { orders } = shop;
</script>

<template>
  <section v-if="shop.session.signedIn" aria-label="Orders">
    <button @click="orders.show(orders.filter === 'all' ? 'open' : 'all')">showing {{ orders.filter }}</button>
    <p v-if="orders.history.loading && !orders.history.current">Loading…</p>
    <ul :aria-busy="orders.history.previous" :style="{ opacity: orders.history.previous ? 0.5 : 1 }">
      <li v-for="order in orders.history.current" :key="order.id">{{ order.id }}: {{ order.total }} €</li>
    </ul>
  </section>
</template>
