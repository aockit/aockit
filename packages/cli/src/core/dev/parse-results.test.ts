import { expect, it } from 'vitest'
import { parseResults } from './parse-results'

it('records custom-runner answers without inventing timings and keeps diagnostic output', () => {
  expect(parseResults('Compiling...\nPart one: -42\npart 2: 007\n')).toEqual({
    results: {
      part1: { result: '-42', time: null },
      part2: { result: '007', time: null }
    },
    output: 'Compiling...'
  })
  expect(
    parseResults('Part 1: 93 (took 0.012345ms)\nℹ Part 2 (2.5 ms): -7')
  ).toEqual({
    results: {
      part1: { result: '93', time: 0.012345 },
      part2: { result: '-7', time: 2.5 }
    },
    output: ''
  })
})
