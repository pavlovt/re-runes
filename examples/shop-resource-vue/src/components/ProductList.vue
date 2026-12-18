<script setup lang="ts">
import { shop } from '../shop/instance.rune';

const { catalog } = shop;
</script>

<template>
  <p v-if="catalog.products.loading && !catalog.products.current">Loading…</p>
  <button v-else-if="catalog.products.error && !catalog.products.current" @click="catalog.products.refetch()">
    Try again
  </button>
  <section v-else>
    <input
      placeholder="Search"
      :value="catalog.query"
      @input="catalog.search(($event.target as HTMLInputElement).value)"
    />
    <ul>
      <li v-for="product in catalog.visible" :key="product.id">
        <button @click="catalog.select(product.id)">{{ product.name }}</button>, {{ product.price }} €
        <button @click="shop.cart.add(product.id)">Add to cart</button>
      </li>
    </ul>
  </section>
</template>
