<script setup lang="ts">
import { $state } from '@re-runes/vue';
import Counter from './Counter.vue';
import Cart from './Cart.vue';
import Todos from './Todos.vue';
import Field from './Field.vue';
import Browser from './Browser.vue';
import Resource from './Resource.vue';
let name = $state('x');
let showBrowser = $state(true);
</script>

<template>
  <Counter />
  <Cart />
  <Todos />
  <Field v-model="name" label="name" />
  <Browser v-if="showBrowser" />
  <Resource />
  <button id="toggle-browser" @click="showBrowser = !showBrowser">toggle</button>
  <p id="name">{{ name }}</p>
</template>
