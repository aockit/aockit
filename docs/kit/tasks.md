---
title: Tasks API
---

# Tasks API <Badge text="experimental" type="warning"/>

aockit provides a simple API for defining tasks, and running them using hotkeys.

Let's say you want to add a task to your project, that meows when you press `m`.

You can do this by adding a `kit.config.ts` file to your project, and adding the following:

```ts
import { defineConfig } from "@aockit/cli";

export default defineConfig({
  tasks: [
    {
      keys: ["m"],
      color: "yellow",
      label: "Meow",
      handler: (ctx) => {
        console.log("meow");
      },
    },
  ],
});
```

We'll come back to the `ctx` object later, but for now, let's just run the task by pressing `m`. It prints meow!

Now, obviously, that isn't very useful, so what if we want to run a linting task using `eslint`?

Task config files load directly in Node under the same rules as solutions. Built-in keys (`r`, `t`, `b`, `f`, `u`, `s`, `v`, `q`, `1`, `2`, Tab, Escape, Page Up/Down, Home/End, `Ctrl+C`, and the up/down arrows) are reserved.

Press `f` in the dashboard to fill a missing or empty `input.txt`, using cached input before downloading. Nonempty input files are left unchanged. After fetching, the solution runs again automatically.

Press `u` to sync the current day's stars and accepted answers from Advent of Code without submitting anything.

Press `s` to review a submission. Progress is refreshed before the part picker and again before sending, so answers accepted through the website are not resubmitted.

Press `v` to read the day's puzzle in a Glow-inspired terminal view. Use `1`/`2` or Tab to switch parts, the arrows or Page Up/Down to scroll, and Home/End to jump to the beginning or end. Press `v` or Escape to return to the dashboard. Part two stays locked until Advent of Code exposes it after part one is complete; reopen the view to refresh it after a website submission.

The `ctx` object exposes the following properties:

- `year`: The year number.
- `day`: The day number.
- `x`: Re-export of `tinyexec`, [repo](https://github.com/tinylibs/tinyexec).

We only need the `x` function, but you can use the rest if you want.

For example, if you want to run `eslint` on your project, you can do this:

```ts
import { defineConfig } from "@aockit/cli";

export default defineConfig({
  tasks: [
    {
      keys: ["l"],
      color: "yellow",
      label: "Run eslint",
      handler: async (ctx) => {
        const { stdout } = await ctx.x("eslint", ["."]);
        console.log(stdout);
      },
    },
  ],
});
```

This will run `eslint .` on your project. Notice that we're calling `eslint` as if its a regular binary, `tinyexec` allows you to call any installed binary from `node_modules`.
