import { readdir, rename, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'pathe'
import { renderReadme } from './generators/readme'
import { data, readme } from './io'
import { planImportMigration } from './migrate-imports'
import {
  type Data,
  type Day,
  formatDay,
  getDayCount,
  getRunner,
  parts
} from './types'
import { accessible } from './utils'

function migrateRunner(entry: Data | Day) {
  const runner = getRunner(entry)
  delete entry.builder
  delete entry.runner
  if (entry.config) {
    delete entry.config.builder
    delete entry.config.runner
  }
  if (runner) {
    entry.config ??= {}
    entry.config.runner = runner
  }
  if (entry.config && !Object.keys(entry.config).length) delete entry.config
}

export async function migrateProjects(
  root: string,
  selectedYear?: string,
  dryRun = false
) {
  const directories = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
  const years = selectedYear
    ? directories.filter((year) => year === selectedYear)
    : directories
  const plan: { description: string; apply: () => Promise<void> }[] = []
  const renames = new Map<string, string>()
  const workspaces: string[] = []
  const warnings: string[] = []
  let found = false

  for (const year of years) {
    const dir = join(root, year)
    if (!(await accessible(join(dir, '.aockit.json')))) continue
    found = true
    workspaces.push(year)
    const conf = await data.load(dir)
    const before = JSON.stringify(conf)

    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (!(entry.isDirectory() && /^[1-9]$/.test(entry.name))) continue
      const padded = formatDay(entry.name)
      if (entries.some(({ name }) => name === padded)) {
        throw new Error(
          `Both ${year}/${entry.name} and ${year}/${padded} exist. Resolve the conflict before migrating.`
        )
      }
      renames.set(resolve(dir, entry.name), resolve(dir, padded))
      plan.push({
        description: `${year}/${entry.name} → ${year}/${padded}`,
        apply: () => rename(join(dir, entry.name), join(dir, padded))
      })
    }

    migrateRunner(conf)
    const days: Data['days'] = {}
    for (const [key, entry] of Object.entries(conf.days)) {
      if (!/^(?:0?[1-9]|1\d|2[0-5])$/.test(key)) {
        throw new Error(
          `Unexpected day key ${JSON.stringify(key)} in ${year}/.aockit.json.`
        )
      }
      const day = formatDay(key)
      if (days[day])
        throw new Error(
          `Both ${Number(day)} and ${day} are recorded in ${year}/.aockit.json. Resolve the conflict before migrating.`
        )
      if (Number(day) > getDayCount(year)) {
        const empty =
          Object.keys(entry).every((key) =>
            parts.some((part) => part === key)
          ) &&
          parts.every(
            (part) =>
              !entry[part].solved &&
              entry[part].result == null &&
              entry[part].time == null &&
              !entry[part].attempts?.length &&
              Object.keys(entry[part]).every((key) =>
                ['solved', 'result', 'time', 'attempts'].includes(key)
              )
          )
        if (empty) continue
        warnings.push(
          `Preserved ${year}/${day}: it contains progress or configuration beyond this year's ${getDayCount(year)} days.`
        )
      }
      migrateRunner(entry)
      for (const part of parts) {
        const record = entry[part]
        if (record.result != null) record.result = String(record.result)
        if (record.attempts) record.attempts = record.attempts.map(String)
      }
      days[day] = entry
    }
    conf.days = days
    if (before !== JSON.stringify(conf)) {
      plan.push({
        description: `Update ${year}/.aockit.json`,
        apply: () => data.save(dir, conf)
      })
    }
    if (await accessible(join(dir, 'README.md'))) {
      const contents = await readme.load(dir)
      const rendered = renderReadme(contents, conf)
      if (rendered !== contents) {
        plan.push({
          description: `Refresh generated sections in ${year}/README.md`,
          apply: () => readme.save(dir, rendered)
        })
      }
    }
  }

  if (!found && selectedYear)
    throw new Error(`No aockit workspace found for ${selectedYear}.`)
  const imports = await planImportMigration(root, workspaces, renames)
  plan.unshift(
    ...imports.changes.map(({ file, content }) => ({
      description: `Fix native Node imports in ${relative(root, file)}`,
      apply: () => writeFile(file, content)
    }))
  )
  warnings.push(...imports.warnings)
  if (!dryRun) for (const { apply } of plan) await apply()
  return [
    ...plan.map(({ description }) => description),
    ...warnings.map((warning) => `Warning: ${warning}`)
  ]
}
