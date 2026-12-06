import { defineCommand } from 'citty'
import { runDay } from '../core/dev'
import { checkDay } from '../core/generators/day'
import { data as conf } from '../core/io'
import { formatDay, getDayCount, normalizeRunner } from '../core/types'

export default defineCommand({
  meta: {
    name: 'start',
    description: 'Start a new challenge.'
  },
  args: {
    day: {
      type: 'positional',
      description: 'The Advent of Code calendar day.',
      required: true
    },
    year: {
      type: 'string',
      description: 'The Advent of Code calendar year.',
      default: new Date().getFullYear().toString(),
      alias: 'y',
      valueHint: '2023'
    },
    template: {
      type: 'string',
      description:
        'Template to use from the name of folder in templates/ folder.',
      alias: 't'
    },
    runner: {
      type: 'string',
      description: 'Use native Node (default) or a custom command.',
      alias: 'r',
      valueHint: 'node|<custom command>'
    },
    builder: {
      type: 'string',
      description: 'DEPRECATED: use --runner instead.',
      alias: 'b'
    },
    once: {
      type: 'boolean',
      description: 'Run once without the interactive dashboard.'
    }
  },
  async run({ args }) {
    const { year, template, runner, builder, once } = args
    if (!/^\d{4}$/.test(year)) throw new Error('Enter a four-digit year.')
    if (
      !/^\d{1,2}$/.test(args.day) ||
      Number(args.day) < 1 ||
      Number(args.day) > getDayCount(year)
    )
      throw new Error(
        `Choose a day from 01 to ${getDayCount(year)} for ${year}.`
      )
    const day = formatDay(args.day)
    if (builder)
      process.stderr.write('DEPRECATED: use --runner instead of --builder.\n')

    await checkDay(year, day, template)

    const data = await conf.load(year)
    if (!data.days[day]) {
      throw new Error(
        `No day ${day} record in ${year}/.aockit.json. Run aoc migrate --year ${year} for older workspaces.`
      )
    }
    return runDay(year, day, data, normalizeRunner(runner ?? builder), once)
  }
})
