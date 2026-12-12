<script setup lang="ts">
import { $state, $derived } from '@re-runes/vue';
import { Todo, todos } from './todos.rune';
let draft = $state('');
const left = $derived(todos.filter((t) => !t.done).length);
function add() {
  todos.push(new Todo(draft));
  draft = '';
}
</script>
<template>
  <ul id="todos"><li v-for="t in todos" :key="t.text" @click="t.done = !t.done">{{ t.label }}</li></ul>
  <input id="draft" v-model="draft" /><button id="addtodo" @click="add">add</button><span id="left">{{ left }} left</span>
</template>
