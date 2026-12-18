<script setup lang="ts">
import { shop } from '../shop/instance.rune';
</script>

<template>
  <header>
    <h1>Shop</h1>
    <span data-testid="cart-count">Cart ({{ shop.cart.count }})</span>{{ ' ' }}
    <template v-if="shop.session.user">
      <span data-testid="user">{{ shop.session.user.name }}</span>{{ ' ' }}
      <button @click="shop.session.signOut()">Sign out</button>
    </template>
    <button v-else @click="shop.session.signIn()">Sign in</button>
  </header>
</template>
