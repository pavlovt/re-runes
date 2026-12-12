<script setup lang="ts">
import { $state, $derived } from '@re-runes/vue';
import { ReactiveMap, ReactiveSet, ReactiveDate, ReactiveURL, ReactiveURLSearchParams, MediaQuery, persisted, searchParam } from '@re-runes/vue/reactivity';
import { innerWidth, online } from '@re-runes/vue/reactivity/window';

const map = new ReactiveMap<string, number>([['a', 1]]);
const set = new ReactiveSet<number>([1]);
const date = new ReactiveDate(0);
const url = new ReactiveURL('https://example.com/p?x=1');
const params = new ReactiveURLSearchParams('q=1');
const media = new MediaQuery('(min-width: 600px)');
const saved = persisted('re-runes-test', { n: 1 });
const tab = searchParam('tab', { default: 'one', parse: (s: string) => s });
const doubled = $derived((map.get('a') ?? 0) * 2);
let tick = $state(0);
defineExpose({ map, set, date, url, params, media, saved, tab, bump: () => tick++ });
</script>
<template>
  <p id="map">{{ [...map.keys()].join() }}:{{ doubled }}</p>
  <p id="set">{{ set.size }}</p>
  <p id="date">{{ date.getTime() }}</p>
  <p id="url">{{ url.href }}|{{ url.searchParams.get('x') }}</p>
  <p id="params">{{ params.toString() }}</p>
  <p id="media">{{ media.current }}</p>
  <p id="saved">{{ saved.current.n }}</p>
  <p id="tab">{{ tab.current }}</p>
  <p id="width">{{ innerWidth.current }}</p>
  <p id="online">{{ online.current }}</p>
  <p id="tick">{{ tick }}</p>
</template>
