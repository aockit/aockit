import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { migrateProjects } from './migrate'

let root: string
const progress = {
  part1: { solved: true, result: 0, time: 0.012345, attempts: [-3] },
  part2: { solved: false, result: null, time: null }
}

async function legacyYear(year: string) {
  const path = join(root, year)
  await mkdir(join(path, '2'), { recursive: true })
  await writeFile(join(path, '2', 'input.txt'), 'puzzle input\n')
  await writeFile(
    join(path, 'README.md'),
    'Keep this.\n<!--SOLUTIONS-->old<!--/SOLUTIONS-->\n<!--RESULTS-->old<!--/RESULTS-->\n'
  )
  await writeFile(
    join(path, '.aockit.json'),
    JSON.stringify({
      year: Number(year),
      builder: 'esbuild',
      days: {
        2: { ...progress, runner: 'cargo run' },
        10: { ...progress, builder: 'jiti' }
      }
    })
  )
  return path
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aockit-migrate-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

it('previews and migrates one year without losing its solution, progress, or custom runner', async () => {
  const path = await legacyYear('2024')
  const other = await legacyYear('2023')
  const preview = await migrateProjects(root, '2024', true)
  expect(preview).toContain('2024/2 → 2024/02')
  expect(await readFile(join(path, '2', 'input.txt'), 'utf8')).toBe(
    'puzzle input\n'
  )
  expect(await migrateProjects(root, '2024')).toEqual(preview)
  expect(await readFile(join(other, '2', 'input.txt'), 'utf8')).toBe(
    'puzzle input\n'
  )
  expect(await readFile(join(path, '02', 'input.txt'), 'utf8')).toBe(
    'puzzle input\n'
  )
  const result = JSON.parse(await readFile(join(path, '.aockit.json'), 'utf8'))
  expect(result).toEqual({
    year: 2024,
    config: { runner: 'node' },
    days: Object.fromEntries(
      ['02', '10'].map((day) => [
        day,
        {
          ...progress,
          part1: {
            solved: true,
            result: '0',
            time: 0.012345,
            attempts: ['-3']
          },
          config: { runner: day === '02' ? 'cargo run' : 'node' }
        }
      ])
    )
  })
  const readme = await readFile(join(path, 'README.md'), 'utf8')
  expect(readme).toContain('Keep this.')
  expect(readme).toContain('](./02)')
  expect(readme).toContain('Time part 1: 0.012345 ms')
  expect(readme.indexOf('Day 02')).toBeLessThan(readme.indexOf('Day 10'))
  expect(await migrateProjects(root, '2024')).toEqual([])
})

it('refuses folder or metadata collisions before writing any selected year', async () => {
  const first = await legacyYear('2023')
  const second = await legacyYear('2024')
  const padded = join(second, '02')
  await mkdir(padded)
  await expect(migrateProjects(root)).rejects.toThrow(
    'Both 2024/2 and 2024/02 exist'
  )
  await rm(padded, { recursive: true })
  const file = join(second, '.aockit.json')
  const conf = JSON.parse(await readFile(file, 'utf8'))
  conf.days['02'] = conf.days['2']
  await writeFile(file, JSON.stringify(conf))
  await expect(migrateProjects(root)).rejects.toThrow(
    'Both 2 and 02 are recorded'
  )
  expect(await readFile(join(first, '2', 'input.txt'), 'utf8')).toBe(
    'puzzle input\n'
  )
  expect(await readFile(join(second, '2', 'input.txt'), 'utf8')).toBe(
    'puzzle input\n'
  )
})

it('migrates imports across renamed days and removes only empty extra calendar records', async () => {
  const path = await legacyYear('2025')
  await mkdir(join(path, '1'))
  await writeFile(
    join(path, '1', 'index.ts'),
    "import { answer, Shape } from '../2/helper.js'\nconst value: Shape = { n: answer }; console.log(value.n)\n"
  )
  await writeFile(
    join(path, '2', 'helper.ts'),
    'export interface Shape { n: number }\nexport const answer = 42\n'
  )
  const file = join(path, '.aockit.json')
  const conf = JSON.parse(await readFile(file, 'utf8'))
  const empty = {
    part1: { solved: false, result: null, time: null },
    part2: { solved: false, result: null, time: null }
  }
  conf.days['13'] = empty
  conf.days['14'] = { ...empty, config: { runner: 'custom-command' } }
  conf.days['25'] = progress
  await writeFile(file, JSON.stringify(conf))
  const preview = await migrateProjects(root, '2025', true)
  expect(preview).toContain('Fix native Node imports in 2025/1/index.ts')
  expect(await readFile(join(path, '1', 'index.ts'), 'utf8')).toContain(
    "'../2/helper.js'"
  )
  expect(await migrateProjects(root, '2025')).toEqual(preview)
  expect(await readFile(join(path, '01', 'index.ts'), 'utf8')).toContain(
    "import { answer, type Shape } from '../02/helper.ts'"
  )
  expect(await readFile(join(path, '02', 'helper.ts'), 'utf8')).toContain(
    'export const answer = 42'
  )
  const migrated = JSON.parse(await readFile(file, 'utf8'))
  expect(migrated.days['13']).toBeUndefined()
  expect(migrated.days['14']).toEqual(conf.days['14'])
  expect(migrated.days['25'].part1.solved).toBe(true)
  const readme = await readFile(join(path, 'README.md'), 'utf8')
  expect(readme).toContain('Total stars: 2/24')
  expect(readme).not.toContain('Day 25')
  expect(await migrateProjects(root, '2025')).toEqual(
    preview.filter((line) => line.startsWith('Warning:'))
  )
})
