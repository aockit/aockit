import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { expect, it, vi } from 'vitest'

it('prints exact answers and fractional timings after async solutions finish', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aockit-runtime-'))
  const input = join(dir, 'input.txt')
  await writeFile(input, 'north\nsouth\n')
  const argv = process.argv
  let output = ''
  const stdout = vi
    .spyOn(process.stdout, 'write')
    .mockImplementation((chunk) => {
      output += String(chunk)
      return true
    })
  try {
    process.argv = [process.execPath, 'fixture', '--input', input]
    vi.stubEnv('CONSOLA_LEVEL', '3')
    const { run } = await import('./index')
    await run({
      part1: ({ read }) => BigInt(read('lines').length) + 9007199254740991n,
      async part2({ raw }) {
        await setTimeout(20)
        return `${raw.length}: north + south`
      }
    })
    expect(output).toContain('9007199254740993')
    expect(output).toContain('12: north + south')
    const times = [...output.matchAll(/(\d+\.\d{6}) ms/g)].map((match) =>
      Number(match[1])
    )
    expect(times).toHaveLength(2)
    expect(times[0]).toBeGreaterThan(0)
    expect(times[1]).toBeGreaterThanOrEqual(15)
  } finally {
    process.argv = argv
    vi.unstubAllEnvs()
    stdout.mockRestore()
    await rm(dir, { recursive: true, force: true })
  }
})
