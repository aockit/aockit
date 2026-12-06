import { existsSync, readFileSync } from 'node:fs'
import { emitKeypressEvents, type Key } from 'node:readline'
import { subscribe } from '@parcel/watcher'
import { join, relative, resolve } from 'pathe'
import { x } from 'tinyexec'
import { getClient } from './client'
import { loadTasks } from './config'
import { runCommand } from './dev/runners/exec'
import { type RunMode, runNode } from './dev/runners/node'
import { promptAnswer, submitAnswer, waitForSubmission } from './dev/submission'
import {
  createDashboard,
  type DashboardState,
  printRun
} from './dev/ui/dashboard'
import type { Task } from './dev/ui/tasks'
import { checkDay } from './generators/day'
import { updateReadme } from './generators/readme'
import { data } from './io'
import { syncProgress } from './sync'
import { type Data, getRunner, parts } from './types'
import { accessible } from './utils'

export async function runDay(
  year: string,
  day: string,
  conf: Data,
  override: string | undefined,
  once: boolean
) {
  const record = conf.days[day]
  const runner = override ?? getRunner(record) ?? getRunner(conf) ?? 'node'
  const dir = resolve(year, day)
  const state: DashboardState = {
    latest: {},
    status: 'Starting…',
    output: '',
    failed: false
  }

  async function run(mode: RunMode, signal: AbortSignal) {
    const { results, output } =
      runner === 'node'
        ? await runNode(dir, mode, signal)
        : await runCommand(dir, runner, signal)
    signal.throwIfAborted()
    if (mode === 'solve') {
      let changed = false
      let updateSolvedTime = false
      for (const part of parts) {
        const result = results[part]
        const saved = record[part]
        if (saved.solved && (!result || saved.result !== result.result))
          continue
        const next = result ?? { result: null, time: null }
        if (saved.result === next.result && saved.time === next.time) continue
        Object.assign(saved, next)
        changed = true
        updateSolvedTime ||= saved.solved
      }
      if (changed) await data.save(year, conf)
      if (updateSolvedTime && (await accessible(join(year, 'README.md'))))
        await updateReadme(year, conf)
    }
    signal.throwIfAborted()
    if (mode === 'solve') state.latest = results
    state.output = output
    state.status =
      mode === 'test'
        ? 'Test run finished.'
        : mode === 'bench'
          ? 'Benchmark finished.'
          : Object.keys(results).length
            ? 'Run complete. Results recorded.'
            : 'Run complete. No answers returned.'
  }

  function fail(error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    const [summary, ...details] = message.split('\n')
    state.status = summary
    if (details.length) state.output = details.join('\n')
    state.failed = true
  }

  const stdin = process.stdin
  if (
    once ||
    !stdin.isTTY ||
    !process.stdout.isTTY ||
    process.env.TERM === 'dumb'
  ) {
    try {
      await run('solve', new AbortController().signal)
    } catch (error) {
      fail(error)
      process.exitCode = 1
    }
    printRun(year, day, record, state)
    return
  }

  let stopped = false
  let revision = 0
  let job: Promise<void> | undefined
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: RunMode | undefined
  let prompting = false
  let quit!: () => void
  const untilQuit = new Promise<void>((resolveQuit) => {
    quit = resolveQuit
  })
  const wasRaw = stdin.isRaw
  const reserved = new Set([
    'q',
    'r',
    't',
    'b',
    'f',
    'u',
    's',
    'v',
    '1',
    '2',
    'tab',
    'escape',
    'pageup',
    'pagedown',
    'home',
    'end',
    'ctrl+c',
    'up',
    'down'
  ])
  const custom = (await loadTasks()).filter(
    ({ keys, disabled }) =>
      !disabled && keys.length > 0 && keys.every((key) => !reserved.has(key))
  )
  const tasks: Task[] = [
    { keys: ['r'], label: 'Run', color: 'cyan', handler: () => queue('solve') },
    {
      keys: ['t'],
      label: 'Test',
      color: 'cyan',
      disabled: runner !== 'node',
      handler: () => queue('test')
    },
    {
      keys: ['b'],
      label: 'Bench',
      color: 'cyan',
      disabled: runner !== 'node',
      handler: () => queue('bench')
    },
    {
      keys: ['f'],
      label: 'Fetch input',
      color: 'cyan',
      handler: () =>
        startJob(async () => {
          const active = new AbortController()
          controller = active
          state.status = 'Fetching input…'
          dashboard.render()
          if (await checkDay(year, day, undefined, active.signal))
            queue('solve')
          else state.status = 'Input already exists. Kept the existing file.'
        })
    },
    {
      keys: ['u'],
      label: 'Sync stars',
      color: 'cyan',
      handler: () =>
        startJob(async () => {
          const active = new AbortController()
          controller = active
          state.status = 'Syncing Advent of Code progress…'
          dashboard.render()
          await syncProgress(year, conf, day, active.signal)
          state.latest = {}
          state.status = 'Stars and accepted answers synced.'
        })
    },
    {
      keys: ['s'],
      label: 'Submit',
      color: 'magenta',
      handler: () => startJob(submit)
    },
    {
      keys: ['v'],
      label: 'View day',
      color: 'cyan',
      handler: () =>
        startJob(async () => {
          const active = new AbortController()
          controller = active
          state.status = 'Fetching puzzle statement…'
          dashboard.render()
          const client = await getClient()
          const problem = await client
            .getProblem(
              String(conf.year),
              String(Number(day)),
              false,
              active.signal
            )
            .finally(() => client.close())
          active.signal.throwIfAborted()
          if (!problem.ok) throw new Error(problem.errors.join(': '))
          dashboard.viewProblem(problem.value)
          state.status = 'Puzzle statement loaded.'
        })
    },
    { keys: ['q'], label: 'Quit', color: 'gray', handler: stop },
    ...custom
  ]
  const dashboard = createDashboard(year, day, runner, record, state, tasks)

  function startJob(action: () => Promise<void>) {
    state.failed = false
    job = action()
      .catch((error) => {
        if (!controller?.signal.aborted) fail(error)
      })
      .finally(() => {
        controller = undefined
        job = undefined
        if (stopped) return
        dashboard.render()
        drain()
      })
  }

  function drain() {
    if (job || timer || !pending || stopped) return
    const mode = pending
    pending = undefined
    const active = new AbortController()
    controller = active
    state.output = ''
    dashboard.resetOutput()
    state.status =
      mode === 'test'
        ? 'Running tests…'
        : mode === 'bench'
          ? 'Benchmarking…'
          : 'Running solution…'
    startJob(() => run(mode, active.signal))
    dashboard.render()
  }

  function queue(mode: RunMode, debounce = false) {
    if (stopped) return
    pending = mode
    if (mode === 'solve') {
      revision++
      state.latest = {}
    }
    controller?.abort()
    clearTimeout(timer)
    timer = debounce
      ? setTimeout(() => {
          timer = undefined
          drain()
        }, 80)
      : undefined
    drain()
  }

  async function submit() {
    const active = new AbortController()
    controller = active
    state.status = 'Checking Advent of Code progress…'
    dashboard.render()
    await syncProgress(year, conf, day, active.signal)
    if (stopped) return
    for (const part of parts) {
      if (record[part].solved) delete state.latest[part]
    }
    if (parts.every((part) => record[part].solved)) {
      state.latest = {}
      state.status =
        'Both parts are already solved on Advent of Code. Progress synced.'
      return
    }
    const wait = waitForSubmission(conf)
    if (wait) throw new Error(wait)
    const before = revision
    prompting = true
    stdin.off('keypress', onKey)
    dashboard.clearForPrompt()
    const answer = await promptAnswer(record, state.latest).finally(() => {
      prompting = false
      if (stopped) return
      stdin.setRawMode(true)
      stdin.on('keypress', onKey)
      stdin.resume()
      dashboard.restoreAfterPrompt()
    })
    if (stopped) return
    if (!answer) {
      state.status = 'Submission cancelled.'
      return
    }
    if (before !== revision)
      throw new Error('Files changed. Review the next run before submitting.')
    state.status = `Submitting part ${answer.key.at(-1)}…`
    dashboard.render()
    const outcome = await submitAnswer(year, day, conf, answer)
    if (outcome === 'already-solved') {
      delete state.latest[answer.key]
      state.status = `Part ${answer.key.at(-1)} was already solved on Advent of Code. Progress synced; no new star claimed.`
      return
    }
    if (answer.time !== null)
      state.latest[answer.key] = { result: answer.result, time: answer.time }
    state.status = `Part ${answer.key.at(-1)} accepted. Star earned!`
  }

  function stop() {
    stopped = true
    if (prompting) stdin.emit('keypress', '\x03', { name: 'c', ctrl: true })
    quit()
  }

  function onKey(_char: string, key?: Key) {
    if (!key || stopped) return
    const keyName = key.name ?? (/^[12]$/.test(_char) ? _char : undefined)
    if (!keyName) return
    // Node reports a standalone Escape as meta=true.
    const name = `${key.shift ? 'shift+' : ''}${key.ctrl ? 'ctrl+' : ''}${key.meta && keyName !== 'escape' ? 'meta+' : ''}${keyName}`
    if (name === 'q' || name === 'ctrl+c') return stop()
    if (state.problem) {
      if (name === 'v' || name === 'escape') return dashboard.closeProblem()
      if (name === '1' || name === '2')
        return dashboard.selectPart(name === '1' ? 0 : 1)
      if (name === 'tab')
        return dashboard.selectPart(state.problem.part === 0 ? 1 : 0)
      if (name === 'pageup' || name === 'pagedown')
        return dashboard.scroll(
          (name === 'pageup' ? 1 : -1) *
            Math.max(1, (process.stdout.rows || 24) - 6)
        )
      if (name === 'home' || name === 'end')
        return dashboard.scroll(
          name === 'home' ? Number.MAX_SAFE_INTEGER : -Number.MAX_SAFE_INTEGER
        )
      if (name !== 'up' && name !== 'down') return
    }
    if (name === 'up' || name === 'down')
      return dashboard.scroll(name === 'up' ? 1 : -1)
    if (job || timer) return
    const task = tasks.find(
      ({ keys, disabled }) => !disabled && keys.includes(name)
    )
    if (!task) return
    const context = { year: Number(year), day: Number(day), x }
    if (!custom.includes(task)) {
      void task.handler(context)
      return
    }
    startJob(async () => {
      dashboard.leave()
      try {
        await task.handler(context)
        state.status = `${task.label} finished.`
      } finally {
        if (!stopped) dashboard.enter()
      }
    })
  }

  const ignores = existsSync('.gitignore')
    ? readFileSync('.gitignore', 'utf8').split(/\r?\n/)
    : []
  const warning =
    ignores.length &&
    !ignores.some((line) => line === '**/input.txt' || line === 'input.txt')
      ? 'Tip: add **/input.txt to .gitignore to keep puzzle inputs private.'
      : ''
  const watcher = await subscribe(
    dir,
    (error, events) => {
      if (error) {
        fail(error)
        dashboard.render()
      } else if (
        events.some((event) => relative(dir, event.path) !== 'README.md')
      )
        queue('solve', true)
    },
    {
      ignore: [
        '**/.*',
        '**/dist/**',
        '**/node_modules/**',
        '**/target/**',
        '**/vendor/**',
        ...ignores.filter((line) => line && !/^[#!]/.test(line))
      ]
    }
  )

  try {
    process.on('SIGINT', stop).on('SIGTERM', stop)
    emitKeypressEvents(stdin)
    stdin.on('keypress', onKey)
    stdin.setRawMode(true)
    stdin.resume()
    dashboard.enter()
    queue('solve')
    if (warning) {
      state.output = warning
      dashboard.render()
    }
    await untilQuit
  } finally {
    clearTimeout(timer)
    controller?.abort()
    stdin.off('keypress', onKey)
    stdin.setRawMode(wasRaw)
    stdin.pause()
    dashboard.leave()
    process.off('SIGINT', stop).off('SIGTERM', stop)
    await watcher.unsubscribe()
    await job
  }
}
