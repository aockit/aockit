---
title: JavaScript Support
---

# JavaScript Support

aockit loads `index.ts`, `index.js`, or their Node module-specific variants directly in a fresh Node worker on every run. Node strips erasable TypeScript syntax without type-checking. Use explicit file extensions on relative imports (for example, `./helpers.ts`) and `import type` for type-only imports. Node does not apply `tsconfig.json` path aliases or support JSX or TypeScript syntax that requires code generation in this mode. See [Node's TypeScript documentation](https://nodejs.org/api/typescript.html) for the full rules.

The `@aockit/core` package provides a `run()` function that you can use to run your solutions, and also write tests for your solutions.

## `run()`

`run({ part1, part2 })` accepts synchronous and asynchronous functions. Return a string, number, or bigint to record an answer, or `undefined` to skip a part. Timing starts immediately before calling each function and ends when it returns or its promise resolves. Input reads, worker startup, and display formatting are not included.

The most commonly used functions are `part1` and `part2`.

Each solution function receives `{ raw, read }`. Import utilities like `sum`, `product`, `asc`, `desc`, and `by` from `@aockit/core`.

#### `read()`

It takes a single parameter, `lines` or `groups`, and returns a list.

- `lines` splits your input by newlines. (`\n`)
- `groups` splits your input by groups. (`\n\n`)

#### `raw`

This is the raw input file, unmodified.

#### `sum()` and `product()`

Adds or multiplies two numbers.

#### `asc` and `desc`

These are `compareFn`s for `Array.sort()`.

- `asc` sorts your list in ascending order.
- `desc` sorts your list in descending order.

## Testing

We also provide a minimal testing framework for testing your solutions. You can add as many tests as you want. It works similarly to your logic for `part1` or `part2`, but you must provide your own input, most likely the example inputs.

Press `t` in the dashboard to run the tests. Test and benchmark results are shown as output rather than recorded as answers.

Example:

```ts
const exampleInput = `.|...\\....
|.-.\\.....
.....|-...
........|.
..........
.........\\
..../.\\\\..
.-.-/..|..l
.|....-|.\\
..//.|....`;

run({
  part1({ raw }) {
    return part1(parseInput(raw));
  },
  part2({ raw }) {
    return part2(parseInput(raw));
  },
  tests: [
    {
      name: "Part 1 example",
      input: exampleInput,
      expected: 46,
      solution({ raw }) {
        return part1(parseInput(raw));
      },
    },
    {
      name: "Part 2 example",
      input: exampleInput,
      expected: 52,
      solution({ raw }) {
        return part2(parseInput(raw));
      },
    },
  ],
});
```
