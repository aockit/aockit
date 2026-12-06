import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from 'aocjs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cache } from '../io'
import { checkDay } from './day'

let root: string
let year: string
let inputPath: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aockit-input-'))
  year = join(root, '2024')
  inputPath = join(year, '02', 'input.txt')
  await mkdir(join(year, '02'), { recursive: true })
  vi.stubEnv('AOC_SESSION', 'fixture')
  vi.spyOn(cache, 'read').mockResolvedValue(undefined)
  vi.spyOn(cache, 'write').mockResolvedValue(undefined)
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

it.each(['missing', 'empty'])(
  'fills %s input from cache without a session',
  async (state) => {
    vi.stubEnv('AOC_SESSION', '')
    if (state === 'empty') await writeFile(inputPath, '')
    vi.spyOn(cache, 'read').mockResolvedValue('cached input\n')
    vi.spyOn(Client.prototype, 'getInput').mockRejectedValue(
      new Error('Network must not be used')
    )
    expect(await checkDay(year, '02')).toBe(true)
    expect(await readFile(inputPath, 'utf8')).toBe('cached input\n')
    expect(await checkDay(year, '02')).toBe(false)
  }
)

it('downloads empty input but preserves a nonempty file, including one edited during fetching', async () => {
  await writeFile(inputPath, '')
  vi.spyOn(Client.prototype, 'getInput').mockResolvedValue({
    ok: true,
    value: 'downloaded input\n'
  })
  expect(await checkDay(year, '02')).toBe(true)
  expect(await readFile(inputPath, 'utf8')).toBe('downloaded input\n')

  vi.spyOn(Client.prototype, 'getInput').mockRejectedValue(
    new Error('Network must not be used')
  )
  expect(await checkDay(year, '02')).toBe(false)
  expect(await readFile(inputPath, 'utf8')).toBe('downloaded input\n')

  await writeFile(inputPath, '')
  vi.spyOn(Client.prototype, 'getInput').mockImplementation(async () => {
    await writeFile(inputPath, 'manually supplied input\n')
    return { ok: true, value: 'server input\n' }
  })
  expect(await checkDay(year, '02')).toBe(false)
  expect(await readFile(inputPath, 'utf8')).toBe('manually supplied input\n')
})

it('leaves empty input untouched on a failed or empty download', async () => {
  await writeFile(inputPath, '')
  vi.spyOn(Client.prototype, 'getInput').mockResolvedValue({
    ok: false,
    errors: ['HTTP 403']
  })
  await expect(checkDay(year, '02')).rejects.toThrow('HTTP 403')
  expect(await readFile(inputPath, 'utf8')).toBe('')
  vi.spyOn(Client.prototype, 'getInput').mockResolvedValue({
    ok: true,
    value: ''
  })
  await expect(checkDay(year, '02')).rejects.toThrow('empty input')
  expect(await readFile(inputPath, 'utf8')).toBe('')
})

it('repairs a missing day README without replacing input, a custom solution, or an existing README', async () => {
  const dir = join(year, '02')
  const readme = join(dir, 'README.md')
  await writeFile(inputPath, 'existing input\n')
  await writeFile(join(dir, 'solution.wat'), '(module)\n')
  const cwd = process.cwd()
  process.chdir(root)
  try {
    expect(await checkDay('2024', '02')).toBe(false)
    expect(await readFile(readme, 'utf8')).toContain('/2024/day/2')
    expect(await readFile(inputPath, 'utf8')).toBe('existing input\n')
    expect(await readFile(join(dir, 'solution.wat'), 'utf8')).toBe('(module)\n')
    await writeFile(readme, 'Personal notes\n')
    expect(await checkDay('2024', '02')).toBe(false)
    expect(await readFile(readme, 'utf8')).toBe('Personal notes\n')
  } finally {
    process.chdir(cwd)
  }
})
