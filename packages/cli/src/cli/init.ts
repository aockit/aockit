import { existsSync } from 'node:fs'
import * as p from '@clack/prompts'
import { defineCommand } from 'citty'
import { colors as c } from 'consola/utils'
import { scaffoldYear } from '../core/generators/year'

export default defineCommand({
  meta: {
    name: 'init',
    description: 'Scaffold an Advent of Code year.'
  },
  args: {
    year: {
      type: 'string',
      alias: 'y',
      description: 'Year to scaffold without prompting.'
    }
  },
  async run({ args }) {
    let year = args.year
    if (!year) {
      const current = new Date().getFullYear()
      const years = Array.from({ length: current - 2014 }, (_, index) =>
        String(current - index)
      )
      p.intro(c.bgGreenBright(c.black(' aockit ')))
      const selected = await p.select({
        message: 'Choose an Advent of Code year.',
        options: years.map((value) => ({ value }))
      })
      if (p.isCancel(selected)) return p.cancel('Operation cancelled.')
      year = selected
    }

    if (!/^\d{4}$/.test(year)) throw new Error('Enter a four-digit year.')
    if (existsSync(year)) throw new Error(`${year} already exists.`)
    await scaffoldYear(year)

    p.outro(`Successfully scaffolded workspace for ${year}.`)
  }
})
