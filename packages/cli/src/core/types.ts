export { getDayCount } from 'aocjs'

export interface Part {
  solved: boolean
  result: string | null
  /** Elapsed milliseconds, including fractional milliseconds. */
  time: number | null
  attempts?: string[]
}

export type PartKey = 'part1' | 'part2'
export const parts = ['part1', 'part2'] as const

interface RunnerConfig {
  runner?: string | null
  builder?: string | null
}

export interface Day extends RunnerConfig {
  config?: RunnerConfig
  part1: Part
  part2: Part
}

export interface Data extends RunnerConfig {
  year: number
  days: Record<string, Day>
  config?: RunnerConfig
  submitAfter?: number
}

export function formatDay(day: string | number) {
  return String(day).padStart(2, '0')
}

export function normalizeRunner(runner?: string | null) {
  const command = runner?.trim()
  if (command === 'esbuild' || command === 'jiti' || command === 'rolldown') {
    return 'node'
  }
  return command || undefined
}

export function getRunner(entry: RunnerConfig & { config?: RunnerConfig }) {
  return normalizeRunner(
    entry.config?.runner ??
      entry.config?.builder ??
      entry.runner ??
      entry.builder
  )
}

export type RunResults = Partial<
  Record<PartKey, { result: string; time: number | null }>
>
