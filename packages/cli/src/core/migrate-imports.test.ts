import { execFileSync } from 'node:child_process'
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { planImportMigration } from './migrate-imports'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aockit-imports-'))
  await fixture('package.json', '{"type":"module"}')
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})
async function fixture(path: string, content: string) {
  const file = join(root, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, content)
  return file
}
async function apply(renames = new Map<string, string>()) {
  const plan = await planImportMigration(root, ['2024'], renames)
  for (const change of plan.changes)
    await writeFile(change.file, change.content)
  for (const [from, to] of renames) await rename(from, to)
  return plan
}
function run(file: string) {
  return execFileSync(process.execPath, [join(root, file)], {
    encoding: 'utf8'
  }).trim()
}

it('migrates mixed types, index and dynamic imports across asymmetrically renamed days for native Node', async () => {
  await fixture(
    '2024/2/types.ts',
    'export default interface Shape { n: number }; export interface Named { n: number }; export const value = 7\n'
  )
  await fixture(
    '2024/2/index.ts',
    'export { value, Named } from "./types.js"\n'
  )
  const entry = await fixture(
    '2024/10/main.ts',
    [
      '// Keep comments and unrelated "../2/types.js" text.',
      'import Shape /* default */, { value, Named as Alias } from "../2/types.js";',
      "import { value as indexed } from '../2';",
      'const shape: Shape = { n: value }; const named: Alias = shape;',
      "const dynamic = await import('../2/types');",
      'console.log(named.n + indexed + dynamic.value);',
      ''
    ].join('\r\n')
  )
  const plan = await apply(
    new Map([[join(root, '2024/2'), join(root, '2024/02')]])
  )
  expect(plan.warnings).toEqual([])
  const source = await readFile(entry, 'utf8')
  expect(source).toContain('import type Shape from "../02/types.ts"\r\n')
  expect(source).toContain(
    '/* default */ { value, type Named as Alias } from "../02/types.ts";'
  )
  expect(source).toContain("from '../02/index.ts'")
  expect(source).toContain("import('../02/types.ts')")
  expect(source).toContain(
    '// Keep comments and unrelated "../2/types.js" text.'
  )
  expect(source.replaceAll('\r\n', '')).not.toContain('\n')
  expect(await readFile(join(root, '2024/02/index.ts'), 'utf8')).toBe(
    'export { value, type Named } from "./types.ts"\n'
  )
  expect(run('2024/10/main.ts')).toBe('21')
  expect(await planImportMigration(root, ['2024'], new Map())).toEqual({
    changes: [],
    warnings: []
  })
})

it('retains default runtime values while annotating named types and handles default-only types', async () => {
  await fixture(
    '2024/lib.ts',
    'export default 4; export type Item = number; export class Box {}\n'
  )
  await fixture(
    '2024/model.ts',
    'export default interface Model { n: number }\n'
  )
  const entry = await fixture(
    '2024/main.ts',
    [
      "import value, { Item, Box } from './lib';",
      "import Model from './model.js';",
      'const item: Item = value; const model: Model = { n: item };',
      'console.log(model.n, new Box() instanceof Box);',
      ''
    ].join('\n')
  )
  expect((await apply()).warnings).toEqual([])
  const source = await readFile(entry, 'utf8')
  expect(source).toContain("import value, { type Item, Box } from './lib.ts'")
  expect(source).toContain("import type Model from './model.ts'")
  expect(run('2024/main.ts')).toBe('4 true')
})

it('preserves actual JS targets, packages, unsupported syntax and unselected years, warning on ambiguous or missing locals', async () => {
  await fixture('2024/value.js', 'export const value = 1\n')
  await fixture('2024/value.ts', 'export interface value {}\n')
  await fixture('2024/ambiguous.ts', 'export const a = 1\n')
  await fixture('2024/ambiguous/index.ts', 'export const a = 2\n')
  const original = [
    "import { value } from './value.js';",
    "import { a } from './ambiguous';",
    "import './missing';",
    "import 'some-package';",
    "import '../2023/helper';",
    'const text = "./value.js";',
    ''
  ].join('\n')
  const entry = await fixture('2024/main.ts', original)
  const other = await fixture(
    '2023/helper.ts',
    "import './other'; export const a = 1\n"
  )
  await fixture('2023/other.ts', 'export const b = 2\n')
  await fixture('2024/build/skip.ts', "import './missing';\n")
  await fixture('2024/types.d.ts', "export * from './missing';\n")
  const plan = await apply()
  expect(plan.warnings).toHaveLength(2)
  expect(plan.warnings.join('\n')).toContain(
    'Ambiguous local import "./ambiguous"'
  )
  expect(plan.warnings.join('\n')).toContain(
    'Unresolved local import "./missing"'
  )
  expect(await readFile(entry, 'utf8')).toBe(
    original.replace("'../2023/helper'", "'../2023/helper.ts'")
  )
  expect(await readFile(other, 'utf8')).toBe(
    "import './other'; export const a = 1\n"
  )
})

it('resolves aliases through tsconfig extends, traverses shared helpers and leaves config alone', async () => {
  const config = '{"extends":"./base.json"}'
  await fixture('tsconfig.json', config)
  await fixture(
    'base.json',
    '{"compilerOptions":{"paths":{"@shared/*":["./shared/*"]}}}'
  )
  await fixture('shared/value.ts', 'export const value = 5\n')
  const shared = await fixture(
    'shared/index.ts',
    "export { value } from './value'\n"
  )
  const entry = await fixture(
    '2024/main.ts',
    "import { value } from '@shared/index'; console.log(value)\n"
  )
  const plan = await apply()
  expect(plan.warnings).toEqual([])
  expect(await readFile(entry, 'utf8')).toBe(
    "import { value } from '../shared/index.ts'; console.log(value)\n"
  )
  expect(await readFile(shared, 'utf8')).toBe(
    "export { value } from './value.ts'\n"
  )
  expect(await readFile(join(root, 'tsconfig.json'), 'utf8')).toBe(config)
  expect(run('2024/main.ts')).toBe('5')
})

it('repairs mjs/cjs references to mts/cts without rewriting unrelated string literals', async () => {
  await fixture('2024/esm.mts', 'export const value = 3\n')
  await fixture('2024/common.cts', 'module.exports = { value: 6 }\n')
  const entry = await fixture(
    '2024/main.ts',
    "import { value } from './esm.mjs'; const common = await import('./common.cjs'); console.log(value + common.default.value, './esm.mjs')\n"
  )
  expect((await apply()).warnings).toEqual([])
  expect(await readFile(entry, 'utf8')).toContain("import('./common.cts')")
  expect(run('2024/main.ts')).toBe('9 ./esm.mjs')
})

it('uses package declarations to identify types without changing package names or editing dependencies', async () => {
  await fixture(
    'node_modules/example/package.json',
    '{"type":"module","exports":{"types":"./index.d.ts","default":"./index.js"}}'
  )
  const declarations =
    'export default interface Model { n: number }; export interface Item { n: number }; export const value: number\n'
  const dependency = await fixture(
    'node_modules/example/index.d.ts',
    declarations
  )
  await fixture('node_modules/example/index.js', 'export const value = 8\n')
  const entry = await fixture(
    '2024/main.ts',
    "import Model, { value, Item } from 'example'; const item: Item = {n: value}; const model: Model = item; console.log(model.n)\n"
  )
  expect((await apply()).warnings).toEqual([])
  expect(await readFile(entry, 'utf8')).toContain(
    "import type Model from 'example'\nimport  { value, type Item } from 'example'"
  )
  expect(await readFile(dependency, 'utf8')).toBe(declarations)
  expect(run('2024/main.ts')).toBe('8')
})

it('leaves ambiguous aliases untouched and honors the selected year config', async () => {
  await fixture(
    'tsconfig.json',
    '{"compilerOptions":{"paths":{"@local":["./wrong.ts"]}}}'
  )
  await fixture(
    '2024/tsconfig.json',
    '{"compilerOptions":{"paths":{"@local":["./helper.ts"],"@ambiguous":["./helper.ts","./other.ts"]}}}'
  )
  await fixture('2024/helper.ts', 'export const value = 1\n')
  await fixture('2024/other.ts', 'export const value = 2\n')
  const entry = await fixture(
    '2024/main.ts',
    "import { value } from '@local'; import '@ambiguous';\n"
  )
  const plan = await apply()
  expect(plan.warnings).toHaveLength(1)
  expect(plan.warnings[0]).toContain('Ambiguous local import "@ambiguous"')
  expect(await readFile(entry, 'utf8')).toBe(
    "import { value } from './helper.ts'; import '@ambiguous';\n"
  )
})

it('preserves existing type clauses, comments and backtick dynamic imports while traversing referenced templates', async () => {
  await fixture(
    'templates/ts/value.ts',
    'export interface Shape { n: number }; export const value = 2\n'
  )
  const template = await fixture(
    'templates/ts/helper.ts',
    "export { Shape as Renamed, value } from './value'\n"
  )
  const entry = await fixture(
    '2024/main.ts',
    [
      "import type { Renamed } from '../templates/ts/helper';",
      "import { type Renamed as Already, /* keep */ value } from '../templates/ts/helper';",
      'const dynamic = await import(`../templates/ts/helper`);',
      'const shape: Renamed = { n: value }; const already: Already = shape; console.log(already.n + dynamic.value);',
      ''
    ].join('\n')
  )
  expect((await apply()).warnings).toEqual([])
  const source = await readFile(entry, 'utf8')
  expect(source).toContain(
    "import type { Renamed } from '../templates/ts/helper.ts'"
  )
  expect(source).toContain('{ type Renamed as Already, /* keep */ value }')
  expect(source).toContain('import(`../templates/ts/helper.ts`)')
  expect(await readFile(template, 'utf8')).toBe(
    "export { type Shape as Renamed, value } from './value.ts'\n"
  )
  expect(run('2024/main.ts')).toBe('4')
  expect(
    (await planImportMigration(root, ['2024'], new Map())).changes
  ).toEqual([])
})

it('does not rewrite arbitrary TS constructs and leaves syntactically invalid sources unchanged', async () => {
  await fixture('2024/value.ts', 'export const value = 1\n')
  const unsupported = await fixture(
    '2024/enum.ts',
    "import { value } from './value'; enum Kind { One = 1 }; console.log(value, Kind.One)\n"
  )
  const invalidSource = "import { from './value';\n"
  const invalid = await fixture('2024/invalid.ts', invalidSource)
  const plan = await apply()
  expect(plan.warnings).toHaveLength(1)
  expect(plan.warnings[0]).toContain('invalid TypeScript syntax')
  expect(await readFile(invalid, 'utf8')).toBe(invalidSource)
  expect(await readFile(unsupported, 'utf8')).toBe(
    "import { value } from './value.ts'; enum Kind { One = 1 }; console.log(value, Kind.One)\n"
  )
})
