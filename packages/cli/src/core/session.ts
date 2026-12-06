import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseEnv } from 'node:util'

export function sessionPath() {
  const home = homedir()
  const dir =
    process.platform === 'win32'
      ? process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
      : process.platform === 'darwin'
        ? join(home, 'Library', 'Application Support')
        : process.env.XDG_DATA_HOME || join(home, '.local', 'share')
  return join(dir, 'aockit', 'session')
}

async function entry() {
  const { AsyncEntry } = await import('@napi-rs/keyring')
  return new AsyncEntry('aockit', 'adventofcode.com', {
    linux: { store: 'secret-service' }
  })
}

function unavailable(error: unknown) {
  const code = (error as NodeJS.ErrnoException).code
  return (
    [
      'PlatformFailure',
      'NoDefaultStore',
      'NotSupportedByStore',
      'ERR_MODULE_NOT_FOUND',
      'MODULE_NOT_FOUND',
      'ERR_DLOPEN_FAILED'
    ].includes(code ?? '') ||
    (error instanceof Error &&
      error.message.startsWith('Cannot find native binding')) ||
    // The native constructor currently wraps missing D-Bus in GenericFailure.
    (code === 'GenericFailure' &&
      error instanceof Error &&
      error.message.startsWith('Platform failure:'))
  )
}

export async function loadSession(): Promise<string | undefined> {
  if (process.env.AOC_SESSION?.trim()) return process.env.AOC_SESSION.trim()
  try {
    const env = parseEnv(await readFile('.env', 'utf8'))
    const session = env.AOC_SESSION || env.SESSION || env.AOC_SESSION_KEY
    if (session?.trim()) return session.trim()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  try {
    const session = await (await entry()).getPassword()
    if (session) return session
  } catch (error) {
    if (!unavailable(error))
      throw new Error(
        'Cannot read the keychain. Unlock it and try again; your session was not changed.'
      )
  }
  try {
    return (await readFile(sessionPath(), 'utf8')).trim() || undefined
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

export async function saveSession(
  session: string,
  warn: (message: string) => void
) {
  const path = sessionPath()
  try {
    await (await entry()).setPassword(session)
  } catch (error) {
    if (!unavailable(error))
      throw new Error(
        'Cannot save to the keychain. Unlock it and try again; no plaintext session was saved.'
      )
    warn(
      `Keychain unavailable. Saving your session in plaintext at ${path}. Owner-only permissions are applied where supported.`
    )
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    if (process.platform !== 'win32') await chmod(dirname(path), 0o700)
    const temp = `${path}.${process.pid}.tmp`
    try {
      await writeFile(temp, session, { mode: 0o600 })
      if (process.platform !== 'win32') await chmod(temp, 0o600)
      await rename(temp, path)
    } finally {
      await rm(temp, { force: true })
    }
    return 'file'
  }
  await rm(path, { force: true })
  return 'keychain'
}
