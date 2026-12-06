import { defineCommand } from 'citty'
import { data } from '../core/io'
import { syncProgress } from '../core/sync'
import { formatDay, getDayCount } from '../core/types'

export default defineCommand({
  meta: {
    name: 'sync',
    description: 'Sync stars and accepted answers from Advent of Code.'
  },
  args: {
    year: {
      type: 'string',
      alias: 'y',
      default: String(new Date().getFullYear()),
      description: 'Year to sync.'
    },
    day: { type: 'string', alias: 'd', description: 'Sync only this day.' }
  },
  async run({ args }) {
    if (!/^\d{4}$/.test(args.year)) throw new Error('Enter a four-digit year.')
    if (
      args.day &&
      (!/^\d{1,2}$/.test(args.day) ||
        Number(args.day) < 1 ||
        Number(args.day) > getDayCount(args.year))
    )
      throw new Error(
        `Choose a day from 01 to ${getDayCount(args.year)} for ${args.year}.`
      )
    const conf = await data.load(args.year)
    await syncProgress(
      args.year,
      conf,
      args.day ? formatDay(Number(args.day)) : undefined
    )
    process.stdout.write(
      `Synced Advent of Code progress for ${args.year}${args.day ? ` day ${formatDay(Number(args.day))}` : ''}.\n`
    )
  }
})
