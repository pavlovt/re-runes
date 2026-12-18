<script setup lang="ts">
import { shop } from '../shop/instance.rune';

const { cart } = shop;
</script>

<template>
  <p v-if="cart.count === 0">Your cart is empty.</p>
  <section v-else aria-label="Cart">
    <ul>
      <li v-for="line in cart.lines" :key="line.productId">
        {{ cart.catalog.find(line.productId)?.name ?? 'Unknown product' }}
        <input
          type="number"
          :value="line.quantity"
          @input="cart.setQuantity(line.productId, Number(($event.target as HTMLInputElement).value))"
        />
      </li>
    </ul>
    <p>{{ cart.count }} items, {{ cart.total }} €</p>
  </section>
</template>
