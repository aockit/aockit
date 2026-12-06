import fsp from 'node:fs/promises'
import { stripVTControlCharacters } from 'node:util'
import consola from 'consola'
import { type Data, formatDay, getDayCount } from './types'

// Treat user output and remote HTML as text rather than terminal commands.
export const terminalText = (value: string) =>
  stripVTControlCharacters(value)
    .replace(/\r\n/g, '\n')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: Strip control codes left after removing ANSI sequences.
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')

export const log = consola.create({ defaults: { tag: '🎄' } })
export const formatTime = (ms: number) =>
  `${ms.toFixed(6).replace(/\.?0+$/, '')} ms`

export function generateData(year: string): string {
  return JSON.stringify(
    {
      year: Number(year),
      days: Object.fromEntries(
        Array.from({ length: getDayCount(year) }, (_, index) => [
          formatDay(index + 1),
          {
            part1: { solved: false, result: null, time: null },
            part2: { solved: false, result: null, time: null }
          }
        ])
      )
    } satisfies Data,
    null,
    2
  )
}

export function accessible(path: string): Promise<boolean> {
  return fsp.access(path).then(
    () => true,
    () => false
  )
}

export function dedent(
  templ: TemplateStringsArray | string,
  ...values: unknown[]
): string {
  let strings = Array.from(typeof templ === 'string' ? [templ] : templ)

  strings[strings.length - 1] = strings[strings.length - 1].replace(
    /\r?\n([\t ]*)$/,
    ''
  )
  const indentLengths = strings.reduce(
    (arr, str) => {
      const matches = str.match(/\n([\t ]+|(?!\s).)/g)
      if (matches) {
        return arr.concat(
          matches.map((match) => match.match(/[\t ]/g)?.length ?? 0)
        )
      }
      return arr
    },
    <number[]>[]
  )

  if (indentLengths.length) {
    const pattern = new RegExp(`\n[\t ]{${Math.min(...indentLengths)}}`, 'g')

    strings = strings.map((str) => str.replace(pattern, '\n'))
  }

  strings[0] = strings[0].replace(/^\r?\n/, '')

  let string = strings[0]

  values.forEach((value, i) => {
    const endentations = string.match(/(?:^|\n)( *)$/)
    const endentation = endentations ? endentations[1] : ''
    let indentedValue = value
    if (typeof value === 'string' && value.includes('\n')) {
      indentedValue = String(value)
        .split('\n')
        .map((str, i) => {
          return i === 0 ? str : `${endentation}${str}`
        })
        .join('\n')
    }

    string += indentedValue + strings[i + 1]
  })

  return string
}
