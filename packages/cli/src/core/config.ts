import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Task } from './dev/ui/tasks'

interface Config {
  tasks: Task[]
}

export function defineConfig(config: Config) {
  return config
}

export async function loadTasks(): Promise<Task[]> {
  const file = ['ts', 'mts', 'js', 'mjs', 'cts', 'cjs']
    .map((ext) => resolve(`kit.config.${ext}`))
    .find(existsSync)
  if (!file) return []
  const { default: config } = await import(pathToFileURL(file).href)
  return config?.tasks ?? []
}
