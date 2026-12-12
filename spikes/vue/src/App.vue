<script setup lang="ts">
import Counter from './Counter.vue';
import Cart from './Cart.vue';
import Todos from './Todos.vue';
import Field from './Field.vue';
import Bridge from './Bridge.vue';
let name = $state('x');
let showBridge = $state(true);
</script>
<template>
  <Counter />
  <Cart />
  <Todos />
  <Field v-model="name" label="name" />
  <Bridge v-if="showBridge" />
  <button id="togglebridge" @click="showBridge = !showBridge">toggle</button>
  <p id="name">{{ name }}</p>
</template>
