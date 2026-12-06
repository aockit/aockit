import { cancel, isCancel, log, outro, password } from '@clack/prompts'
import { defineCommand } from 'citty'
import { saveSession } from '../core/session'

export default defineCommand({
  meta: {
    name: 'login',
    description: 'Save your Advent of Code session in the OS keychain.'
  },
  async run() {
    if (!process.stdin.isTTY)
      throw new Error('Run aoc login in an interactive terminal.')
    const session = await password({
      message: 'Paste the value of your Advent of Code session cookie.',
      validate: (value) =>
        /^[a-f0-9]+$/i.test(value.trim())
          ? undefined
          : 'Paste only the hexadecimal cookie value, without session=.'
    })
    if (isCancel(session)) return cancel('Login cancelled.')
    const storage = await saveSession(session.trim(), log.warn)
    outro(
      storage === 'keychain'
        ? 'Session saved in your OS keychain.'
        : 'Session saved in the local fallback file.'
    )
  }
})
