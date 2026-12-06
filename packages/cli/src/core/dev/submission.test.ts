import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { data } from '../io'
import type { Data } from '../types'
import { submitAnswer } from './submission'

let root: string
let year: string
let conf: Data
const answer = { key: 'part1' as const, result: '42', time: 0.25 }
const progress = (solved: boolean) =>
  new Response(`<a href="/auth/logout">Log out</a><main>
    <article class="day-desc"><h2>--- Day 1: Fixture ---</h2></article>
    ${solved ? '<p>Your puzzle answer was <code>17</code>.</p>' : ''}
  </main>`)

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aockit-submit-'))
  year = join(root, '2026')
  await mkdir(year)
  vi.stubEnv('AOC_SESSION', 'fixture')
  vi.stubEnv('AOC_PROXY', '')
  conf = {
    year: 2026,
    days: {
      '01': {
        part1: { solved: false, result: '42', time: 0.25 },
        part2: { solved: false, result: null, time: null }
      }
    }
  }
  await data.save(year, conf)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

it('imports a website-accepted answer without posting a stale local answer', async () => {
  vi.stubGlobal('fetch', (_url: string, options: RequestInit) => {
    if (options.method === 'POST')
      return Promise.reject(new TypeError('fetch failed'))
    return Promise.resolve(progress(true))
  })
  expect(await submitAnswer(year, '01', conf, answer)).toBe('already-solved')
  expect((await data.load(year)).days['01'].part1).toEqual({
    solved: true,
    result: '17',
    time: null
  })
})

it('reconciles a website submission made after the CLI progress check', async () => {
  let posted = false
  vi.stubGlobal('fetch', (_url: string, options: RequestInit) => {
    if (options.method === 'POST') {
      posted = true
      return Promise.resolve(
        new Response(
          "<main>You don't seem to be solving the right level. Did you already complete it?</main>"
        )
      )
    }
    return Promise.resolve(progress(posted))
  })
  expect(await submitAnswer(year, '01', conf, answer)).toBe('already-solved')
  expect((await data.load(year)).days['01'].part1.result).toBe('17')
  expect(conf.days['01'].part1.attempts).toBeUndefined()
})

it('still saves an accepted CLI answer and its measured time', async () => {
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) =>
    options.method === 'POST'
      ? new Response("<main>That's the right answer!</main>")
      : progress(false)
  )
  expect(await submitAnswer(year, '01', conf, answer)).toBe('accepted')
  expect((await data.load(year)).days['01'].part1).toEqual({
    solved: true,
    result: '42',
    time: 0.25
  })
})

it('does not submit if the progress check fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValue(new TypeError('fetch failed'))
  )
  await expect(submitAnswer(year, '01', conf, answer)).rejects.toThrow(
    'Check your connection and AOC_PROXY'
  )
  expect((await data.load(year)).days['01'].part1.solved).toBe(false)
})
