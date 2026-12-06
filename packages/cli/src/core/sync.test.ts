import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from 'aocjs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { data } from './io'
import { syncProgress } from './sync'
import type { Data } from './types'

let root: string
let year: string
let conf: Data
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aockit-sync-'))
  year = join(root, '2025')
  await mkdir(year)
  vi.stubEnv('AOC_SESSION', 'fixture')
  conf = {
    year: 2025,
    days: {
      '12': {
        part1: { solved: true, result: 'wrong-account', time: 0.125 },
        part2: { solved: false, result: 'local', time: 0.5 }
      }
    }
  }
  await data.save(year, conf)
  await writeFile(
    join(year, 'README.md'),
    'Custom text\n<!--RESULTS-->old<!--/RESULTS-->'
  )
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

it('syncs the final bonus star and accepted answer without inventing a historical runtime', async () => {
  vi.spyOn(Client.prototype, 'getDayProgress').mockResolvedValue({
    ok: true,
    value: { stars: 2, answers: ['42'] }
  })
  const visibleRecord = conf.days['12']
  await syncProgress(year, conf, '12')
  expect(conf.days['12']).toBe(visibleRecord)
  expect(await data.load(year)).toEqual({
    year: 2025,
    days: {
      '12': {
        part1: { solved: true, result: '42', time: null },
        part2: { solved: true, result: null, time: null }
      }
    }
  })
  const readme = await readFile(join(year, 'README.md'), 'utf8')
  expect(readme).toContain('Custom text')
  expect(readme).toContain('Total stars: 2/24')
  expect(readme).toContain('Time part 1: -')
  conf.days['12'].part1.time = 0.03125
  await data.save(year, conf)
  await syncProgress(year, conf, '12')
  expect((await data.load(year)).days['12'].part1.time).toBe(0.03125)
})

it('uses server stars, ignores out-of-calendar days, and leaves unsolved local answers intact', async () => {
  vi.spyOn(Client.prototype, 'getCalendar').mockResolvedValue({
    ok: true,
    value: { '1': 1, '12': 0, '13': 2 }
  })
  vi.spyOn(Client.prototype, 'getDayProgress').mockResolvedValue({
    ok: true,
    value: { stars: 1, answers: ['-17'] }
  })
  await syncProgress(year, conf)
  expect(conf.days['01'].part1).toEqual({
    solved: true,
    result: '-17',
    time: null
  })
  expect(conf.days['12'].part1).toEqual({
    solved: false,
    result: 'wrong-account',
    time: 0.125
  })
  expect(conf.days['13']).toBeUndefined()
})

it('does not write partial progress when the server response fails', async () => {
  vi.spyOn(Client.prototype, 'getCalendar').mockResolvedValue({
    ok: true,
    value: { '1': 0, '12': 2 }
  })
  vi.spyOn(Client.prototype, 'getDayProgress').mockResolvedValue({
    ok: false,
    errors: ['HTTP 403']
  })
  const before = await readFile(join(year, '.aockit.json'), 'utf8')
  const visible = structuredClone(conf)
  await expect(syncProgress(year, conf)).rejects.toThrow('HTTP 403')
  expect(conf).toEqual(visible)
  expect(await readFile(join(year, '.aockit.json'), 'utf8')).toBe(before)
  expect(await readFile(join(year, 'README.md'), 'utf8')).toContain('old')
})
