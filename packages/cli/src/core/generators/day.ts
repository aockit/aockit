import fsp from 'node:fs/promises'
import { join } from 'pathe'
import { getClient } from '../client'
import { cache } from '../io'
import { processTemplate } from '../templates'
import { formatDay } from '../types'
import { accessible, log } from '../utils'
import { scaffoldYear } from './year'

export function generateCode(): string {
  return `import { run } from "@aockit/core";

run({});
`
}

export function generateDayReadme(year: number, day: number): string {
  return `
# 🎄 Advent of Code ${year} • day ${formatDay(day)} 🎄

Task description: [link](https://adventofcode.com/${year}/day/${day})
`
}

export async function checkDay(
  year: string,
  day: string,
  template?: string,
  signal?: AbortSignal
): Promise<boolean> {
  const dir = join(year, day)
  const inputPath = join(dir, 'input.txt')
  const ensureReadme = () =>
    fsp
      .writeFile(
        join(dir, 'README.md'),
        generateDayReadme(Number(year), Number(day)),
        { flag: 'wx' }
      )
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error
      })
  const legacy = join(year, String(Number(day)))
  if (legacy !== dir && (await accessible(legacy))) {
    throw new Error(
      `${legacy} uses an old day path. Run aoc migrate --year ${year} first.`
    )
  }
  if ((await accessible(inputPath)) && (await fsp.stat(inputPath)).size > 0) {
    await ensureReadme()
    return false
  }

  let input = await cache.read(year, day)
  if (!input) {
    const request = await (await getClient()).getInput(
      year,
      String(Number(day)),
      signal
    )
    if (!request.ok) throw new Error(request.errors.join(': '))
    input = request.value
    if (!input) throw new Error('Advent of Code returned an empty input.')
    signal?.throwIfAborted()
    await cache.write(year, day, input)
  }
  signal?.throwIfAborted()
  if ((await accessible(inputPath)) && (await fsp.stat(inputPath)).size > 0) {
    await ensureReadme()
    return false
  }
  if (!(await accessible(year))) await scaffoldYear(year)
  if (!(await accessible(dir))) {
    if (template) {
      await processTemplate(year, day, template, dir, {
        year: Number(year),
        day: Number(day),
        paddedDay: day
      })
    } else {
      await fsp.mkdir(dir)
      await fsp.writeFile(join(dir, 'index.ts'), generateCode())
    }
    log.success(`Scaffolded ${dir}.`)
  }
  signal?.throwIfAborted()
  await fsp.writeFile(inputPath, input)
  await ensureReadme()
  return true
}
