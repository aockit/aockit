import { stripVTControlCharacters } from 'node:util'
import type { RunResults } from '../types'

export function parseResults(stdout: string) {
  const results: RunResults = {}
  const output = stdout.split(/\r?\n/).filter((line) => {
    const text = stripVTControlCharacters(line)
    const after = /^Part ([12]): (.+) \(took (\d+(?:\.\d+)?)\s*ms\)$/.exec(text)
    const before = /^(?:ℹ\s+)?Part ([12]) \((\d+(?:\.\d+)?)\s*ms\): (.+)$/.exec(
      text
    )
    const match = after ?? before
    if (!match) {
      const plain = /^Part (one|two|[12]): (.+)$/i.exec(text)
      if (!plain) return true
      const part = ['1', 'one'].includes(plain[1].toLowerCase())
        ? 'part1'
        : 'part2'
      results[part] = { result: plain[2], time: null }
      return false
    }
    const [, part, first, second] = match
    const result = after ? first : second
    const time = Number(after ? second : first)
    if (!Number.isFinite(time)) return true
    results[part === '1' ? 'part1' : 'part2'] = { result, time }
    return false
  })
  return { results, output: output.join('\n').trimEnd() }
}
