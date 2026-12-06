import { confirm, isCancel, select, text } from '@clack/prompts'
import { join } from 'pathe'
import { getClient, SubmitErrors } from '../client'
import { updateReadme } from '../generators/readme'
import { data } from '../io'
import { syncProgress } from '../sync'
import {
  type Data,
  type Day,
  type PartKey,
  parts,
  type RunResults
} from '../types'
import { accessible } from '../utils'

export interface Answer {
  key: PartKey
  result: string
  time: number | null
}

export function waitForSubmission(conf: Data) {
  const seconds = Math.ceil(((conf.submitAfter ?? 0) - Date.now()) / 1000)
  if (seconds > 0)
    return `Advent of Code asked you to wait. Try again in ${seconds}s.`
}

export async function promptAnswer(
  record: Day,
  latest: RunResults
): Promise<Answer | undefined> {
  const key = await select({
    message: 'Which part do you want to submit?',
    options: parts
      .filter((part) => !record[part].solved)
      .map((part) => ({
        value: part,
        label: `Part ${part.at(-1)}`,
        hint:
          latest[part]?.result.trim() && !/[\r\n]/.test(latest[part].result)
            ? 'latest answer'
            : 'enter answer'
      }))
  })
  if (isCancel(key)) return

  const run = latest[key]
  let result = run?.result.trim()
  if (!result || /[\r\n]/.test(result)) {
    const entered = await text({
      message: run?.result.includes('\n')
        ? 'Enter the answer shown by the multiline output.'
        : 'Enter your answer.',
      validate: (value) =>
        value.trim() ? undefined : 'Enter a non-empty answer.'
    })
    if (isCancel(entered)) return
    result = entered.trim()
  }

  if (record[key].attempts?.includes(result)) {
    throw new Error(
      'This answer has already been rejected. It was not sent again.'
    )
  }
  const accepted = await confirm({
    message: `Send ${JSON.stringify(result)} for part ${key.at(-1)} to Advent of Code?`,
    initialValue: false
  })
  if (accepted !== true) return
  return { key, result, time: run?.result.trim() ? run.time : null }
}

export async function submitAnswer(
  year: string,
  day: string,
  conf: Data,
  answer: Answer
) {
  const part = answer.key === 'part1' ? 1 : 2
  await syncProgress(year, conf, day)
  const record = conf.days[day][answer.key]
  if (record.solved) return 'already-solved'
  const wait = waitForSubmission(conf)
  if (wait) throw new Error(wait)
  if (part === 2 && !conf.days[day].part1.solved)
    throw new Error(
      'Part 2 is locked. Complete part 1 on Advent of Code first.'
    )
  const client = await getClient()
  const response = await client
    .submit(String(conf.year), String(Number(day)), part, answer.result)
    .finally(() => client.close())
  if (!response.ok) {
    if (response.errors.includes(SubmitErrors.NotSolvingTheRightLevel)) {
      await syncProgress(year, conf, day)
      if (conf.days[day][answer.key].solved) return 'already-solved'
    }
    const wrong = response.errors.includes(SubmitErrors.IncorrectAnswer)
    if (wrong) {
      record.attempts ??= []
      record.attempts.push(answer.result)
    }
    if (response.retryAfterMs)
      conf.submitAfter = Date.now() + response.retryAfterMs
    if (wrong || response.retryAfterMs) await data.save(year, conf)
    throw new Error(
      [response.errors.join(': '), waitForSubmission(conf)]
        .filter(Boolean)
        .join('. ')
    )
  }

  Object.assign(record, {
    solved: true,
    result: answer.result,
    time: answer.time
  })
  delete conf.submitAfter
  await data.save(year, conf)
  if (await accessible(join(year, 'README.md'))) await updateReadme(year, conf)
  return 'accepted'
}
