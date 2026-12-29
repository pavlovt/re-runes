---
'@re-runes/react': patch
---

An `$effect` in a component that uses a class instance it read while rendering (`const { search } = shop`, a prop, `useFactory`, a context store) no longer runs again after every change of that instance. It runs again when what it read of the instance changes, or when it is another instance, as it already did for an instance from a `*.rune` file or in `$state`. The same holds for an object with getters or a `$state` object that a factory made. Before, an effect that opened a subscription which writes into the instance opened it again without end.

An effect that uses the instance through a `$derived` in the component (`$derived(todo.label())`) still runs again whenever that `$derived` is made again, which is after each change of the instance.
