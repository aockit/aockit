import { colors as c, colorize } from 'consola/utils'
import wrapAnsi from 'wrap-ansi'
import { type Day, parts, type RunResults } from '../../types'
import { formatTime, terminalText } from '../../utils'
import { renderProblem } from './problem'
import type { Task } from './tasks'

export interface DashboardState {
  latest: RunResults
  status: string
  output: string
  failed: boolean
  problem?: { html: string; part: 0 | 1 }
}

function lines(year: string, day: string, record: Day, state: DashboardState) {
  const stars = parts.filter((part) => record[part].solved).length
  return {
    title: `aockit  /  ${year} · Day ${day}`,
    stars: `${'★'.repeat(stars)}${'☆'.repeat(2 - stars)}  ${stars}/2 stars`,
    results: parts.map((part, index) => {
      const saved = record[part]
      const latest = state.latest[part]
      const result = latest?.result ?? (saved.solved ? saved.result : null)
      const time = latest?.time ?? (saved.solved ? saved.time : null)
      const answer = result === null ? '—' : JSON.stringify(result)
      const timing = time === null ? '' : `  ·  ${formatTime(time)}`
      return {
        label: `Part ${index + 1}  ${saved.solved ? '★' : '○'}`,
        answer,
        timing,
        result
      }
    })
  }
}

export function printRun(
  year: string,
  day: string,
  record: Day,
  state: DashboardState
) {
  const frame = lines(year, day, record, state)
  const text = [
    `${frame.title}  ·  ${frame.stars}`,
    ...frame.results.map(
      ({ label, answer, timing }) => `${label}  ${answer}${timing}`
    ),
    state.status,
    state.output
  ]
    .filter(Boolean)
    .join('\n')
  const stream = state.failed ? process.stderr : process.stdout
  stream.write(`${terminalText(text)}\n`)
}

export function createDashboard(
  year: string,
  day: string,
  runner: string,
  record: Day,
  state: DashboardState,
  tasks: Task[]
) {
  const stdout = process.stdout
  let entered = false
  let scroll = 0
  let problemScroll = 0

  function render() {
    if (!entered) return
    const width = Math.max(1, (stdout.columns || 80) - 1)
    const height = stdout.rows || 24
    const wrap = (text: string) =>
      wrapAnsi(text, width, { hard: true, trim: false }).split('\n')
    const frame = lines(year, day, record, state)
    const heading = wrap(
      `${c.bold(c.cyan(frame.title))}   ${c.yellow(frame.stars)}`
    )
    const details: string[] = []
    const summary = frame.results.flatMap(
      ({ label, answer, timing, result }) => {
        const row = wrap(
          `  ${c.bold(label)}   ${terminalText(answer)}${c.gray(timing)}`
        )
        if (row.length <= 2 && !result?.includes('\n')) return row
        details.push(`${label}\n${result ?? answer}`)
        return wrap(
          `  ${c.bold(label)}   ${c.gray('see Output')}${c.gray(timing)}`
        )
      }
    )
    const controls: string[] = []
    let controlRow = ''
    for (const { keys, label, color, disabled } of tasks) {
      if (disabled) continue
      const control = `${colorize(color, `[${keys[0]}]`)} ${terminalText(label)}`
      const next = controlRow ? `${controlRow}   ${control}` : control
      if (wrap(next).length > 1 && controlRow) {
        controls.push(...wrap(controlRow))
        controlRow = control
      } else controlRow = next
    }
    if (controlRow) controls.push(...wrap(controlRow))
    const status = wrap(
      state.failed
        ? c.red(terminalText(state.status))
        : c.cyan(terminalText(state.status))
    )
    const statements = state.problem && renderProblem(state.problem.html, width)
    const header = state.problem
      ? [
          ...heading,
          ...wrap(
            c.gray(
              `  Puzzle reader  ·  Part ${state.problem.part + 1}${statements?.length === 1 ? '  ·  Part 2 locked' : ''}`
            )
          ),
          ''
        ]
      : [
          ...heading,
          ...wrap(
            c.gray(`  ${terminalText(runner)}  ·  watching ${year}/${day}`)
          ),
          '',
          ...summary,
          '',
          ...status
        ]
    const footer = (
      state.problem
        ? [
            '',
            ...wrap(
              `${c.cyan('[1]')} Part 1   ${c.cyan('[2]')} Part 2   ${c.cyan('[Tab]')} Switch part   ${c.gray('[v/Esc]')} Back`
            ),
            ...wrap(
              c.gray(
                '  ↑/↓ Scroll  ·  PgUp/PgDn Page  ·  Home/End  ·  [q] Quit'
              )
            )
          ]
        : ['', ...controls]
    ).slice(-Math.max(1, height - 2))
    const content = [...details, state.output].filter(Boolean).join('\n')
    const body = state.problem
      ? (statements?.[state.problem.part] ?? [
          ...wrap(c.yellow('Part 2 is locked.')),
          '',
          ...wrap(
            'Complete part 1 on Advent of Code first, then reopen the day view.'
          )
        ])
      : content
        ? wrap(terminalText(content).replaceAll('\t', '  '))
        : []
    const available = Math.max(
      0,
      height - header.length - footer.length - (state.problem ? 0 : 2)
    )
    scroll = Math.min(scroll, Math.max(0, body.length - available))
    problemScroll = Math.min(
      problemScroll,
      Math.max(0, body.length - available)
    )
    const end = body.length - scroll
    const output = state.problem
      ? body.slice(problemScroll, problemScroll + available)
      : body.length && available
        ? [
            '',
            c.gray(
              body.length > available
                ? '  Output  ·  ↑/↓ to scroll'
                : '  Output'
            ),
            ...body.slice(Math.max(0, end - available), end)
          ]
        : []
    const headerAndOutput = [...header, ...output].slice(
      0,
      height - footer.length
    )
    const visible = [
      ...headerAndOutput,
      ...Array.from(
        { length: height - footer.length - headerAndOutput.length },
        () => ''
      )
    ]
    stdout.write(
      `\x1b[H\x1b[J${[...visible, ...footer].slice(0, height).join('\r\n')}`
    )
  }

  return {
    render,
    enter() {
      if (entered) return
      entered = true
      stdout.write('\x1b[?1049h\x1b[?25l')
      stdout.on('resize', render)
      render()
    },
    leave() {
      if (!entered) return
      entered = false
      stdout.off('resize', render)
      stdout.write('\x1b[?1049l\x1b[?25h')
    },
    scroll(by: number) {
      if (state.problem) problemScroll = Math.max(0, problemScroll - by)
      else scroll = Math.max(0, scroll + by)
      render()
    },
    viewProblem(html: string) {
      if (!renderProblem(html, stdout.columns || 80).length)
        throw new Error(
          'Could not find the Advent of Code puzzle. Check your session.'
        )
      state.problem = { html, part: 0 }
      problemScroll = 0
      render()
    },
    closeProblem() {
      delete state.problem
      render()
    },
    selectPart(part: 0 | 1) {
      if (!state.problem) return
      state.problem.part = part
      problemScroll = 0
      render()
    },
    resetOutput() {
      scroll = 0
    },
    clearForPrompt() {
      stdout.off('resize', render)
      stdout.write('\x1b[H\x1b[J\x1b[?25h')
    },
    restoreAfterPrompt() {
      if (!entered) return
      stdout.write('\x1b[?25l')
      stdout.on('resize', render)
      render()
    }
  }
}
