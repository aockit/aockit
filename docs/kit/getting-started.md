---
title: Getting Started
description: Getting Started with aockit
---

# Getting Started

## Installation

Use Node.js 22.18+ on the Node 22 LTS line, or Node.js 24+. The CLI runs TypeScript directly in Node; there's no solution bundler to install.

```sh
pnpm init
pnpm add -D @aockit/cli @aockit/core
```

## Usage

Run `pnpm aoc init` to choose a year, or `pnpm aoc init --year 2026` to skip the prompt. `aockit` is also an alias for `aoc`.

At this point, you'll need to add your Advent of Code browser session key, which requires a few more steps:

1. Open [adventofcode.com](https://adventofcode.com) and log in.
2. Open your Chrome or Firefox DevTools (F12).
3. Go to the Application tab.
4. On the sidebar, under the Storage section, expand Cookies and click on https://adventofcode.com.
5. Find the cookie named "session" and copy its value.
6. Run `pnpm aoc login` and paste the cookie into the masked prompt.

Login saves the session in your OS keychain using `@napi-rs/keyring`. If the native backend is unavailable, it warns before saving plaintext in the app's data directory: `$XDG_DATA_HOME/aockit/session` (default `~/.local/share/aockit/session`) on Linux, `~/Library/Application Support/aockit/session` on macOS, or `%LOCALAPPDATA%\aockit\session` on Windows. Owner-only permissions are applied on Unix. A locked or denied keychain does not trigger plaintext fallback; unlock it and retry.

You can still set `AOC_SESSION` in the environment or your project's `.env` file. Environment values take precedence over `.env`, then the keychain, then the fallback file. Legacy `SESSION` and `AOC_SESSION_KEY` in `.env` remain supported. Keep `.env` out of Git. Login stores the cookie without testing it against the network.

Run `pnpm aoc start 01 --year 2026` to scaffold `2026/01`, download its input, and open the terminal dashboard. Both `1` and `01` select the same day. Add `**/input.txt` to `.gitignore` to keep puzzle inputs private.

The dashboard runs your solution immediately and reruns it on file changes. Press `r` to rerun, `t` for tests, `b` for benchmarks, `f` to fetch missing or empty input, `u` to sync stars, `s` to review and confirm a submission, or `q` to quit. `--once` (also the default when piping output) runs without the dashboard or hotkeys.

Each completed solve records answer strings and elapsed milliseconds in `<year>/.aockit.json`. A failed or cancelled submission does not award a star. After AoC accepts an answer, the CLI saves the star and refreshes the year's generated README sections. For a multiline answer, enter the decoded text at the prompt. The CLI will not resend a known wrong answer and respects waits reported by AoC.

Years before 2025 have 25 days; 2025 onward use the shortened 12-day calendar. Scaffolding and validation use this limit, and README star totals are out of 50 or 24 respectively. The 12-day schedule for future years is assumed unless Advent of Code announces another change.

## Sync progress from Advent of Code

Run `pnpm aoc sync --year 2025` to import stars and accepted answers, or add `--day 12` to sync one day. The dashboard's `u` key syncs the current day. Sync recognizes the final day's bonus completion star even though it has no second submitted answer. It refreshes generated README sections, never submits answers, and does not invent historical runtimes: matching answers retain their local timing, while newly imported or changed answers have no timing until rerun. Unsolved local answers are retained. Requests are sequential with a one-second gap between puzzle pages; a failed response leaves progress unchanged.

## Migrate an existing workspace

Update `@aockit/cli` and `@aockit/core` together, then run these commands from the workspace root with the dashboard closed:

```sh
pnpm aoc migrate --dry-run
pnpm aoc migrate
```

Pass `--year 2024` to migrate just that year. Migration renames folders and day keys (`1` → `01`, etc.), normalizes legacy Node runner settings, and refreshes generated README sections. It preserves inputs, custom commands, and saved progress, and stops before writing if it finds conflicting day folders or records. For shortened calendars, it removes only empty out-of-range JSON placeholders; records containing progress or custom configuration are kept with a warning, and folders are never deleted. It does not contact AoC or guess which stars were earned.

Migration also repairs static imports, re-exports, and literal dynamic imports in selected years and referenced helpers: it adds real file extensions, resolves directory indexes, rewrites `.js` specifiers pointing to TypeScript, follows padded folder renames, and converts resolvable local TypeScript path aliases to relative imports. It adds `import type` annotations only when the compiler proves an export is type-only. Ambiguous or unresolved paths are left unchanged with a warning. Check the dry-run output and review the diff before running solutions.

Remove `esbuild`, `jiti`, or `rolldown` from your own dev dependencies if nothing else uses them. Migration does not rewrite dependencies or custom links. JSX and syntax that needs JS generation (such as enums) still require adaptation for [native Node](/kit/typescript) or your own transpiler command.
