import { resolve } from 'pathe'
import { x } from 'tinyexec'
import { parseResults } from '../parse-results'
import type { RunOutput } from './node'

export async function runCommand(
  dir: string,
  runner: string,
  signal: AbortSignal
): Promise<RunOutput> {
  const [cmd, ...args] = runner.split(/\s+/)
  signal.throwIfAborted()
  const command = x(cmd, args, { nodeOptions: { cwd: resolve(dir) } })
  const abort = () => {
    command.kill()
  }
  signal.addEventListener('abort', abort, { once: true })
  try {
    const { exitCode, stdout, stderr } = await command
    signal.throwIfAborted()
    if (exitCode !== 0)
      throw new Error(stderr.trim() || `Command exited with code ${exitCode}.`)
    const { results, output } = parseResults(stdout)
    return {
      results,
      output: [output, stderr.trimEnd()].filter(Boolean).join('\n')
    }
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
