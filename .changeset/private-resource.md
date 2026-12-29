---
'@re-runes/core': patch
'@re-runes/react': patch
---

React: a `resource`, or another instance that runs while it is followed, in a `#private` rune field (`#list = $state.raw(resource(…))`) now starts when a component reads it through a getter, a method or a `$derived` field of the class. Before, it never started and `loading` stayed `true`. One that no component has read is still not started.

In development, a component that reads a `resource`, `MediaQuery` or the like that it does not follow, such as one in a plain private field (`#list = resource(…)`), is now warned about. The warning no longer appears for an instance in an object that a factory made, which is followed.
