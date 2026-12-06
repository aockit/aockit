---
title: Language Support
---

# Language Support

aockit supports languages other than JavaScript and TypeScript, by running your solution in the specified runner command from your template. Powered by [@parcel/watcher](https://npmjs.com/package/@parcel/watcher), it will watch your solution files and run your `runner` command whenever they change.

You can also pass a command directly, for example `aoc start 01 --runner "cargo run"`. Commands run from the day folder. To record an answer for either part, print a line in this format (with elapsed milliseconds measured by your solution):

```text
Part 1: -42 (took 0.013215ms)
```

Print other lines normally; they will appear in the output panel. Custom commands do not use the Node runner's `t` (test) and `b` (benchmark) hotkeys. See [templates](/kit/templates) for more information.
