<script setup lang="ts">
import { MediaQuery, ReactiveDate } from '@re-runes/core/reactivity';
import { bridgeRead, bridgeOwner } from '../bridge.js';
const mq = bridgeOwner(new MediaQuery('(min-width: 600px)', false));
const date = bridgeOwner(new ReactiveDate(1000));
const wide = $derived(bridgeRead(mq, 'current', () => mq.current));
const time = $derived(bridgeRead(date, 'time', () => date.getTime()));
(globalThis as any).__date = date;
</script>
<template><u id="bridge">{{ wide }} {{ time }}</u></template>
