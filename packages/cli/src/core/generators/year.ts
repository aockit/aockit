import fsp from 'node:fs/promises'
import { join } from 'pathe'
import { data } from '../io'
import { type Data, formatDay, getDayCount } from '../types'
import { dedent, formatTime, generateData } from '../utils'

export async function scaffoldYear(year: string) {
  await fsp.mkdir(year)
  await fsp.writeFile(join(year, '.aockit.json'), generateData(year))
  await fsp.writeFile(
    join(year, 'README.md'),
    generateReadme(await data.load(year))
  )
}

export function generateDayBadges(config: Data): string {
  return dedent(
    Object.entries(config.days)
      .filter(([day]) => Number(day) <= getDayCount(config.year))
      .sort(([a], [b]) => Number(a) - Number(b))
      .map((value) => {
        const { part1, part2 } = value[1]
        const day = formatDay(value[0])

        const color =
          part1.solved && part2.solved
            ? 'green'
            : part1.solved || part2.solved
              ? 'yellow'
              : 'gray'

        const badge = `![Day](https://badgen.net/badge/${day}/%E2%98%8${
          part1.solved ? 5 : 6
        }%E2%98%8${part2.solved ? 5 : 6}/${color})`

        return color !== 'gray' ? `[${badge}](./${day})` : badge
      })
      .join('\n')
  )
}

export function generateResults(config: Data): string {
  let totalTime = 0
  let totalStars = 0

  const results = Object.entries(config.days)
    .filter(([day]) => Number(day) <= getDayCount(config.year))
    .sort(([a], [b]) => Number(a) - Number(b))
    .map((value) => {
      const { part1, part2 } = value[1]
      const day = formatDay(value[0])

      let timeBoth = 0

      if (part1.solved) {
        totalStars++
        totalTime += part1.time ?? 0
        timeBoth += part1.time ?? 0
      }
      if (part2.solved) {
        totalStars++
        totalTime += part2.time ?? 0
        timeBoth += part2.time ?? 0
      }

      return dedent`
 \`\`\`
 Day ${day}
 Time part 1: ${part1.time !== null && part1.solved ? formatTime(part1.time) : '-'}
 Time part 2: ${part2.time !== null && part2.solved ? formatTime(part2.time) : '-'}
 Both parts: ${timeBoth !== 0 ? formatTime(timeBoth) : '-'}
 \`\`\`
    `
    })
    .join('\n\n')

  const summary = dedent`
\`\`\`
Total stars: ${totalStars}/${getDayCount(config.year) * 2}
Total time: ${formatTime(totalTime)}
\`\`\`
`

  return [results, summary].join('\n\n')
}

export function generateReadme(config: Data): string {
  const badges = generateDayBadges(config)
  const results = generateResults(config)

  return `
<!-- Entries between SOLUTIONS and RESULTS tags are auto-generated -->

[![Advent of Code](https://badgen.net/badge/Advent%20of%20Code/${config.year}/blue)](https://adventofcode.com/${config.year})

# 🎄 Advent of Code ${config.year} 🎄

## Solutions

<!--SOLUTIONS-->

${badges}

<!--/SOLUTIONS-->

_Click a badge to go to the specific day._

---

## Results

<!--RESULTS-->

${results}

<!--/RESULTS-->

---

✨🎄🎁🎄🎅🎄🎁🎄✨
  `
}
