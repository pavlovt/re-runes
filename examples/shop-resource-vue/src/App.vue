<script setup lang="ts">
import CartSummary from './components/CartSummary.vue';
import CheckoutForm from './components/CheckoutForm.vue';
import Failures from './components/Failures.vue';
import Header from './components/Header.vue';
import OrderHistory from './components/OrderHistory.vue';
import ProductDetails from './components/ProductDetails.vue';
import ProductList from './components/ProductList.vue';
import { shop } from './shop/instance.rune';
</script>

<template>
  <Header />
  <Failures />
  <main>
    <ProductDetails v-if="shop.catalog.selected" />
    <ProductList v-else />
  </main>
  <CartSummary />
  <CheckoutForm />
  <OrderHistory />
</template>
