import fsp from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'pathe'
import type { Data } from './types'

class FileOperationError extends Error {
  constructor(
    message: string,
    public originalError?: unknown
  ) {
    super(message)
    this.name = 'FileOperationError'
  }
}

export const data = {
  load: async (year: string): Promise<Data> => {
    try {
      const filePath = join(year, '.aockit.json')
      const rawData = await fsp.readFile(filePath, { encoding: 'utf-8' })

      try {
        const parsedData = JSON.parse(rawData)

        return parsedData as Data
      } catch (parseError) {
        throw new FileOperationError('Invalid JSON configuration', parseError)
      }
    } catch (readError) {
      throw new FileOperationError(
        `Failed to read configuration for year ${year}`,
        readError
      )
    }
  },

  save: async (year: string, _data: Data): Promise<void> => {
    try {
      const filePath = join(year, '.aockit.json')
      const temp = `${filePath}.${process.pid}.tmp`
      try {
        await fsp.writeFile(temp, `${JSON.stringify(_data, null, 2)}\n`)
        await fsp.rename(temp, filePath)
      } finally {
        await fsp.rm(temp, { force: true })
      }
    } catch (error) {
      throw new FileOperationError(
        `Failed to save configuration for year ${year}`,
        error
      )
    }
  }
}

export const readme = {
  /**
   * Load README.md contents
   * @param year - The year directory to load README from
   * @returns README contents as a string
   * @throws {FileOperationError} If file reading fails
   */
  load: async (year: string): Promise<string> => {
    try {
      const filePath = join(year, 'README.md')
      return await fsp.readFile(filePath, { encoding: 'utf-8' })
    } catch (error) {
      throw new FileOperationError(
        `Failed to read README for year ${year}`,
        error
      )
    }
  },

  /**
   * Save README.md contents
   * @param year - The year directory to save README to
   * @param contents - Contents to write to README
   * @throws {FileOperationError} If file writing fails
   */
  save: async (year: string, contents: string): Promise<void> => {
    try {
      const filePath = join(year, 'README.md')
      await fsp.writeFile(filePath, contents, {
        encoding: 'utf-8',
        flag: 'w' // Explicitly overwrite
      })
    } catch (error) {
      throw new FileOperationError(
        `Failed to save README for year ${year}`,
        error
      )
    }
  }
}

const homeDir = homedir()
const CACHE_DIR =
  process.platform === 'darwin'
    ? join(homeDir, 'Library', 'Caches', 'aockit')
    : process.platform === 'win32'
      ? join(homeDir, 'AppData', 'Local', 'aockit')
      : process.platform === 'linux'
        ? join(homeDir, '.cache', 'aockit')
        : join(homeDir, '.aockit')

async function read(year: string, day: string) {
  for (const key of new Set([String(Number(day)), day])) {
    try {
      return await fsp.readFile(join(CACHE_DIR, year, key), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
}

async function write(year: string, day: string, data: string) {
  const filePath = join(year, String(Number(day)))
  const pathname = join(CACHE_DIR, filePath)
  await fsp.mkdir(dirname(pathname), { recursive: true })
  return await fsp.writeFile(pathname, data)
}

export const cache = {
  read,
  write
}
