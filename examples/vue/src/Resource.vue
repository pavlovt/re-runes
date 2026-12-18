<script setup lang="ts">
import { filter, list } from './posts.rune';
</script>
<template>
  <button id="res-filter" @click="filter.status = filter.status === 'all' ? 'open' : 'all'">showing {{ filter.status }}</button>
  <button id="res-reload" @click="list.refetch()">reload</button>
  <p id="res-status">{{ list.loading ? 'loading' : list.error ? 'failed' : 'ready' }}</p>
  <ul id="res-list"><li v-for="post in list.current" :key="post.id">{{ post.title }}</li></ul>
</template>
