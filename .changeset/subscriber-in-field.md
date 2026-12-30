---
'@re-runes/core': patch
'@re-runes/react': patch
---

A value that is read through `createSubscriber` is followed when it sits in a `$state.raw` field of a class. In React `start` never ran for it, so a query or an action of torioki in a class field kept its first value on the page. It holds for a read of the field, of a `$derived` field, of a getter and of a method, for an instance of a component and of a module, and for any plain object with getters in such a field, such as what a factory made. An `$effect` in the class that only reads the value is no longer needed.
