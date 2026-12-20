<script setup lang="ts">
import LoopChild from './LoopChild.vue';
import { shared } from './loop-store.rune';
</script>

<template>
  <div><LoopChild v-for="(item, i) in shared.list" :key="i" :item="item" /></div>
</template>
