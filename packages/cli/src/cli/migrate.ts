import { defineCommand } from 'citty'
import { migrateProjects } from '../core/migrate'

export default defineCommand({
  meta: {
    name: 'migrate',
    description:
      'Migrate existing aockit workspaces to padded days and native Node.'
  },
  args: {
    year: {
      type: 'string',
      alias: 'y',
      description: 'Migrate only this year.'
    },
    'dry-run': {
      type: 'boolean',
      description: 'Preview changes without writing files.'
    }
  },
  async run({ args }) {
    const changes = await migrateProjects(
      process.cwd(),
      args.year,
      args['dry-run']
    )
    const summary = changes.length
      ? `${args['dry-run'] ? 'Would apply:' : 'Applied:'}\n${changes.map((change) => `  ${change}`).join('\n')}`
      : 'No migration changes needed.'
    process.stdout.write(`${summary}\n`)
  }
})
