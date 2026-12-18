<script setup lang="ts">
import { shop } from '../shop/instance.rune';

const { details } = shop.catalog;
</script>

<template>
  <p v-if="details.loading && !details.current">Loading…</p>
  <article v-else-if="details.current">
    <h2>{{ details.current.name }}</h2>
    <p>{{ details.current.price }} €</p>
    <button @click="shop.catalog.select(undefined)">Back</button>
  </article>
</template>
