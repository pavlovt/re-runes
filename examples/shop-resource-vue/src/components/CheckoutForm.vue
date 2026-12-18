<script setup lang="ts">
import { shop } from '../shop/instance.rune';

const { checkout, session } = shop;
</script>

<template>
  <p v-if="checkout.orderId">Thank you! Your order is {{ checkout.orderId }}.</p>
  <p v-else-if="!session.signedIn">Sign in to place your order.</p>
  <form v-else @submit.prevent="checkout.place()">
    <input
      placeholder="Street"
      :value="checkout.address.street"
      @input="checkout.setAddress({ street: ($event.target as HTMLInputElement).value })"
    />
    <input
      placeholder="City"
      :value="checkout.address.city"
      @input="checkout.setAddress({ city: ($event.target as HTMLInputElement).value })"
    />
    <p v-if="checkout.error" role="alert">{{ checkout.error }}</p>
    <button :disabled="!checkout.canPlace">{{ checkout.placing ? 'Placing…' : 'Place order' }}</button>
  </form>
</template>
