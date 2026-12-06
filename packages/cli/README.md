# 🎄 aockit

A polyglot CLI for [Advent of Code](https://adventofcode.com). It scaffolds two-digit day folders, downloads puzzle input, and watches your solutions in a terminal dashboard. It records answers and precise timings, and updates stars and the year README after accepted submissions.

## Usage

Use Node.js 22.18+ on the Node 22 line, or Node.js 24+.

```sh
pnpm add -D @aockit/cli @aockit/core
pnpm aoc init
pnpm aoc start 01 --year 2026
```

Before downloading inputs or submitting answers, run `pnpm aoc login` and paste your Advent of Code `session` cookie into the masked prompt. It saves to the OS keychain with `@napi-rs/keyring`, or warns and uses a plaintext app-data file when the backend is unavailable. Locked keychains do not silently downgrade. Alternatively, use `AOC_SESSION` in your environment or `.env`. Keep `.env` out of Git and add `**/input.txt` to `.gitignore` to keep downloaded inputs private.

`1` and `01` both select `<year>/01`. Years through 2024 have 25 days; 2025 onward use 12. The dashboard runs on start and when files change. Use `r` to rerun, `t` for tests, `b` for benchmarks, `f` to fetch input, `u` to sync stars, `s` to review and confirm a submission, `v` to view the puzzle, and `q` to quit. Use `--once` for plain output without watching. The `aockit` executable is an alias for `aoc`.

The puzzle reader uses Glow-inspired styling for headings, emphasis, links, and code. Use `1`/`2` or Tab to switch parts, arrows or Page Up/Down to scroll, Home/End to jump, and `v` or Escape to return. Part two is available only after completing part one on Advent of Code. Reopen the reader to refresh it after submitting on the website.

Submitting refreshes server progress before choosing a part and before sending the confirmed answer. Website-accepted answers are imported rather than resubmitted, including when a website submission races with the CLI. Network failures return a connection/proxy error rather than a bare “fetch failed”.

Input fetching fills missing or empty `input.txt` files, reuses cached input before downloading, and never replaces a nonempty file. Startup follows the same rules. Fetching from the dashboard automatically reruns your solution.

Use `pnpm aoc sync --year 2025` (optionally `--day 12`) to import server stars and accepted answers and refresh the README. The final completion star needs no second answer. Matching answers keep measured timings; newly imported or changed answers get unknown timings rather than fabricated ones. Sync does not submit answers.

## Solutions

```ts
import { run } from '@aockit/core'

run({
  part1: ({ read }) => read('lines').length,
  part2: async ({ raw }) => raw.length,
  tests: [
    { name: 'Line count', input: 'a\nb', expected: 2, solution: ({ read }) => read('lines').length },
  ],
})
```

Node runs JavaScript or erasable TypeScript directly. Use explicit extensions on relative imports (`./helpers.ts`) and `import type` for type-only imports. Return a string, number, or bigint from a solution, or `undefined` to skip the part. Solve runs store result strings and elapsed milliseconds in `<year>/.aockit.json`; tests and benchmarks do not change those records.

## Custom runners and templates

Pass a command such as `aoc start 01 --runner "cargo run"`, or put that command in a `runner` file under `templates/<name>` and use `aoc start 01 -t <name>`. Commands run in the day folder. To record a part result, print a line such as `Part 1: -42 (took 0.013215ms)`.

## Migrating an existing workspace

Update the CLI and core packages together, close the dashboard, then run these commands from the workspace root:

```sh
pnpm aoc migrate --dry-run
pnpm aoc migrate
```

Use `--year 2024` to limit migration to one year. Migration pads folders and JSON day keys, converts legacy builder settings to native Node, and updates generated README sections without overwriting conflicting folders or records. It fixes resolvable local imports, indexes, TypeScript aliases, cross-day references, and proven type-only imports. Ambiguous paths remain unchanged with warnings. Empty JSON placeholders beyond the shortened calendar are removed, but progress, custom configuration, and all folders are preserved. Migration does not contact Advent of Code or rewrite dependencies or custom links.

Remove esbuild, jiti, or Rolldown from your own dependencies if no other tools use them. JSX, TypeScript enums, and unresolved bundler aliases still require adaptation to [Node's TypeScript rules](https://nodejs.org/api/typescript.html) or a custom runner.

## License

Copyright (c) 2024 taskylizard. MIT Licensed.
