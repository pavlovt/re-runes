---
'@re-runes/angular': patch
'@re-runes/core': patch
---

Angular: deep state gives the same item however you get it. `list.indexOf(list[0])` and `includes` find the item, so `list.splice(list.indexOf(item), 1)` removes that item and not the last one. `find`, `filter`, `map`, `slice`, `at`, a `for` loop, `pop` or `splice`, and a getter that returns items give the item that `list[0]` gives, so a `computed` or an `OnPush` child that got an item from them now follows it. Assigning an item to a ref, another list or another object keeps it the same item, and a component class kept in state is not wrapped. A `push` in an effect no longer makes the effect run again when the array is at the top (`log = $state([])`); `state.log.push(x)` still does, because reading `state.log` follows `state`.

Breaking: a method read from deep state is no longer bound to it. `const { push } = list; push(2)`, `const { inc } = state; inc()`, `[1, 2].forEach(state.inc)`, `setTimeout(state.tick)` and `@Input() onSave = state.save` used to work and now lose `this`. To move, call the method on the object, or bind it: `state.inc.bind(state)`.

Core: state holds the object that a handle stands for, not the handle. A React handle from `useShown` (`new Proxy(live, {})`) that is stored in state is stored as `live`, so `state.x === handle` is false and `indexOf(handle)` finds it. State no longer keeps an identity for each version.
