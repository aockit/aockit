import type { ColorName } from 'consola/utils'
import type { x } from 'tinyexec'

type TaskHandlerContext = {
  year: number
  day: number
  x: typeof x
}

export interface Task {
  keys: string[]
  label: string
  color: ColorName
  disabled?: boolean
  handler: (context: TaskHandlerContext) => void | Promise<void>
}
