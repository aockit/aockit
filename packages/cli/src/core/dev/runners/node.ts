import { existsSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { resolve } from 'pathe'
import type { RunResults } from '../../types'
import { parseResults } from '../parse-results'

export type RunMode = 'solve' | 'test' | 'bench'

export interface RunOutput {
  results: RunResults
  output: string
}

export function runNode(dir: string, mode: RunMode, signal: AbortSignal) {
  const entry = [
    'index.ts',
    'index.js',
    'index.mts',
    'index.mjs',
    'index.cts',
    'index.cjs'
  ]
    .map((file) => resolve(dir, file))
    .find(existsSync)
  if (!entry)
    throw new Error(`No index.ts or JavaScript entry point in ${dir}.`)

  const argv = [`--input=${resolve(dir, 'input.txt')}`]
  if (mode !== 'solve') argv.push(`--${mode}`)

  return new Promise<RunOutput>((resolveRun, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(entry, {
      argv,
      workerData: { aockit: true },
      stdout: true,
      stderr: true
    })
    const abort = () => void worker.terminate()
    signal.addEventListener('abort', abort, { once: true })
    const results: RunResults = {}
    let stdout = ''
    let stderr = ''
    worker.stdout.setEncoding('utf8').on('data', (chunk) => {
      stdout += chunk
    })
    worker.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr += chunk
    })
    worker.on('message', (message) => {
      if (message?.type !== 'aockit:result') return
      const { part, result, time } = message
      if (
        (part === 1 || part === 2) &&
        typeof result === 'string' &&
        Number.isFinite(time) &&
        time >= 0
      ) {
        results[part === 1 ? 'part1' : 'part2'] = { result, time }
      }
    })
    worker.once('error', reject)
    worker.once('exit', (code) => {
      signal.removeEventListener('abort', abort)
      const output = [stdout.trimEnd(), stderr.trimEnd()]
        .filter(Boolean)
        .join('\n')
      if (signal.aborted) reject(signal.reason)
      else if (code !== 0)
        reject(new Error(output || `Solution exited with code ${code}.`))
      else if (mode === 'solve' && Object.keys(results).length === 0) {
        const legacy = parseResults(stdout)
        resolveRun({
          results: legacy.results,
          output: [legacy.output, stderr.trimEnd()].filter(Boolean).join('\n')
        })
      } else resolveRun({ results, output })
    })
  })
}
