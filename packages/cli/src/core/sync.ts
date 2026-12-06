import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { getClient } from './client'
import { updateReadme } from './generators/readme'
import { data } from './io'
import { type Data, formatDay, getDayCount, parts } from './types'
import { accessible } from './utils'

export async function syncProgress(
  year: string,
  conf: Data,
  day?: string,
  signal?: AbortSignal
) {
  const client = await getClient()
  try {
    const next = structuredClone(conf)
    const calendar = day
      ? { ok: true as const, value: { [day]: -1 } }
      : await client.getCalendar(String(conf.year), signal)
    if (!calendar.ok) throw new Error(calendar.errors.join(': '))
    let fetched = false
    for (const [key, stars] of Object.entries(calendar.value)) {
      if (Number(key) < 1 || Number(key) > getDayCount(conf.year)) continue
      const padded = formatDay(Number(key))
      next.days[padded] ??= {
        part1: { solved: false, result: null, time: null },
        part2: { solved: false, result: null, time: null }
      }
      const record = next.days[padded]
      let count = stars
      let answers: string[] | undefined
      if (day || stars > 0) {
        if (fetched) await setTimeout(1000, undefined, { signal })
        const progress = await client.getDayProgress(
          String(conf.year),
          String(Number(key)),
          signal
        )
        if (!progress.ok) throw new Error(progress.errors.join(': '))
        count = progress.value.stars
        answers = progress.value.answers
        if (!day && count !== stars)
          throw new Error('Progress changed while syncing. Try again.')
        fetched = true
      }
      for (const [index, part] of parts.entries()) {
        record[part].solved = index < count
        if (index < count && answers) {
          const answer = answers[index] ?? null
          if (record[part].result !== answer) record[part].time = null
          record[part].result = answer
        }
      }
    }
    signal?.throwIfAborted()
    if (JSON.stringify(next) !== JSON.stringify(conf))
      await data.save(year, next)
    for (const [key, record] of Object.entries(next.days)) {
      if (conf.days[key]) Object.assign(conf.days[key], record)
      else conf.days[key] = record
    }
    if (await accessible(join(year, 'README.md')))
      await updateReadme(year, conf)
  } finally {
    await client.close()
  }
}
