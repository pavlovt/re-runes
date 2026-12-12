<script setup lang="ts">
import { $derived } from '@re-runes/vue';
import { MediaQuery, ReactiveDate, ReactiveMap, persisted, searchParam } from '@re-runes/vue/reactivity';
import { innerWidth } from '@re-runes/vue/reactivity/window';

const wide = new MediaQuery('(min-width: 800px)', false);
const date = new ReactiveDate(1000);
const map = new ReactiveMap<string, number>();
const saved = persisted('example-vue', { clicks: 0 });
const tab = searchParam('tab', { default: 'one', parse: (s: string) => s });
const entries = $derived([...map.keys()].join());
</script>

<template>
  <p id="wide">{{ wide.current }}</p>
  <p id="width">{{ innerWidth.current }}</p>
  <p id="time">{{ date.getTime() }}</p>
  <button id="time-add" @click="date.setTime(date.getTime() + 1)">+1</button>
  <p id="map">{{ entries }}</p>
  <button id="map-add" @click="map.set('k' + map.size, 1)">add</button>
  <p id="saved">{{ saved.current.clicks }}</p>
  <button id="saved-add" @click="saved.current.clicks++">save</button>
  <p id="tab">{{ tab.current }}</p>
  <button id="tab-set" @click="tab.current = 'two'">two</button>
</template>
