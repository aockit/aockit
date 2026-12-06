# @aockit/cli

## 0.1.0

### Minor Changes

- 65f3371: Run solutions in native Node workers without esbuild, jiti, or Rolldown. The terminal dashboard records fractional-millisecond timings, submits confirmed answers, and updates stars and README summaries. Day folders and metadata keys now use two digits. Use `aoc migrate --dry-run` to preview upgrading an existing workspace and `aoc migrate` to apply it. The CLI requires Node.js 22.18+ on the Node 22 line or Node.js 24+.

  Press `f` to fetch missing or empty input from cache or Advent of Code and rerun the solution. Existing nonempty input files are preserved.

  Add `aoc login` with native OS keychain storage and a warned app-data plaintext fallback only when the keychain backend is unavailable. Add `aoc sync` and the dashboard's `u` hotkey to import server stars and accepted answers, including the final completion star, without fabricating runtimes. Support the 12-day calendar introduced in 2025. Migration repairs resolvable native Node imports and removes only empty extra calendar placeholders while preserving user work.

  Bundle packages with tsdown and upgrade Biome, Vitest, and stable VitePress. Solution execution remains native Node; tsdown's Rolldown is only used to build the distributed packages.

### Patch Changes

- Updated dependencies [65f3371]
- Updated dependencies [30f2e0b]
  - @aockit/core@0.1.0
  - aocjs@1.1.0
