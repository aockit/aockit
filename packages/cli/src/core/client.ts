import { Client } from 'aocjs'
import { loadSession } from './session'

export { SubmitErrors } from 'aocjs'

export async function getClient() {
  const session = await loadSession()
  if (!session)
    throw new Error(
      'Run aoc login or set AOC_SESSION before contacting Advent of Code.'
    )
  return new Client({ session })
}
