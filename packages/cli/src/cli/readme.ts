import { defineCommand } from 'citty'
import { updateReadme } from '../core/generators/readme'

export default defineCommand({
  meta: { name: 'readme' },
  args: {
    year: {
      type: 'positional',
      required: true,
      description: 'The advent year.'
    }
  },
  async run({ args }) {
    const { year } = args
    await updateReadme(year)
    process.stdout.write(`Updated README for ${year}.\n`)
  }
})
