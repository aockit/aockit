import { generateDayBadges, generateResults } from '../generators/year'
import { data, readme } from '../io'
import type { Data } from '../types'

export function renderReadme(contents: string, conf: Data) {
  return contents
    .replace(
      /<!--SOLUTIONS-->[\s\S]*?<!--\/SOLUTIONS-->/g,
      () =>
        `<!--SOLUTIONS-->\n\n${generateDayBadges(conf)}\n\n<!--/SOLUTIONS-->`
    )
    .replace(
      /<!--RESULTS-->[\s\S]*?<!--\/RESULTS-->/g,
      () => `<!--RESULTS-->\n\n${generateResults(conf)}\n\n<!--/RESULTS-->`
    )
}

export async function updateReadme(year: string, conf?: Data) {
  const before = await readme.load(year)
  const after = renderReadme(before, conf ?? (await data.load(year)))
  if (before !== after) await readme.save(year, after)
}
