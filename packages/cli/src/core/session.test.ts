import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadSession, saveSession, sessionPath } from './session'

const keychain = vi.hoisted(() => ({
  value: null as string | null,
  error: undefined as Error | undefined,
  home: ''
}))
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  homedir: () => keychain.home
}))
vi.mock('@napi-rs/keyring', () => ({
  AsyncEntry: class {
    constructor() {
      if (keychain.error) throw keychain.error
    }
    getPassword() {
      return Promise.resolve(keychain.value)
    }
    setPassword(value: string) {
      keychain.value = value
      return Promise.resolve()
    }
  }
}))

let root: string
const cwd = process.cwd()
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aockit-session-'))
  keychain.home = root
  process.chdir(root)
  vi.stubEnv('AOC_SESSION', '')
  vi.stubEnv('XDG_DATA_HOME', root)
  vi.stubEnv('LOCALAPPDATA', root)
  keychain.value = null
  keychain.error = undefined
})
afterEach(async () => {
  process.chdir(cwd)
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

it('uses the keychain without warnings, removing an older plaintext session', async () => {
  keychain.error = Object.assign(
    new Error('Platform failure: no D-Bus session'),
    { code: 'GenericFailure' }
  )
  const warnings: string[] = []
  expect(
    await saveSession('old-fixture', (message) => warnings.push(message))
  ).toBe('file')
  expect(warnings).toHaveLength(1)
  expect(await readFile(sessionPath(), 'utf8')).toBe('old-fixture')
  if (process.platform !== 'win32')
    expect((await stat(sessionPath())).mode & 0o777).toBe(0o600)
  expect(await loadSession()).toBe('old-fixture')

  keychain.error = undefined
  warnings.length = 0
  expect(
    await saveSession('new-fixture', (message) => warnings.push(message))
  ).toBe('keychain')
  expect(warnings).toEqual([])
  await expect(readFile(sessionPath())).rejects.toHaveProperty('code', 'ENOENT')
  expect(await loadSession()).toBe('new-fixture')
})

it('does not downgrade an inaccessible keychain to plaintext', async () => {
  keychain.error = Object.assign(new Error('Keychain is locked'), {
    code: 'NoStorageAccess'
  })
  const warnings: string[] = []
  await expect(
    saveSession('fixture', (message) => warnings.push(message))
  ).rejects.toThrow('no plaintext session was saved')
  expect(warnings).toEqual([])
  await expect(readFile(sessionPath())).rejects.toHaveProperty('code', 'ENOENT')
  await expect(loadSession()).rejects.toThrow('Unlock it')
})

it('prefers environment then project dotenv over the stored session', async () => {
  keychain.value = 'stored'
  await writeFile('.env', 'SESSION=legacy\nAOC_SESSION="project"\n')
  expect(await loadSession()).toBe('project')
  vi.stubEnv('AOC_SESSION', ' environment ')
  expect(await loadSession()).toBe('environment')
  vi.stubEnv('AOC_SESSION', '')
  await writeFile('.env', 'SESSION=legacy\n')
  expect(await loadSession()).toBe('legacy')
})
