import { existsSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import {
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep
} from 'node:path'
import * as ast from 'typescript/unstable/ast'
import { API, SymbolFlags } from 'typescript/unstable/sync'

const ignored = new Set(['node_modules', '.git', '.amp', 'dist', 'build'])
const extensions = ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs']

function allowed(file: string) {
  return (
    !(
      file.split(sep).some((part) => ignored.has(part)) ||
      /\.d\.[cm]?ts$/.test(file)
    ) && extensions.includes(extname(file))
  )
}

function isFile(file: string) {
  return existsSync(file) && statSync(file).isFile()
}

function existingTargets(base: string) {
  if (isFile(base)) return [base]
  const extension = extname(base)
  let candidates: string[] = []
  if (!extension)
    candidates = extensions.flatMap((suffix) => [
      base + suffix,
      join(base, `index${suffix}`)
    ])
  else if (['.js', '.mjs', '.cjs'].includes(extension)) {
    const suffix = { '.js': '.ts', '.mjs': '.mts', '.cjs': '.cts' }[extension]
    candidates = [base.slice(0, -extension.length) + suffix]
  }
  return candidates.filter(
    (candidate) => allowed(candidate) && isFile(candidate)
  )
}

type Edit = { start: number; end: number; text: string }

/** Plans source-range edits on the old paths, before the caller renames days. */
export async function planImportMigration(
  workspaceRoot: string,
  years: string[],
  renames: Map<string, string>
): Promise<{
  changes: { file: string; content: string }[]
  warnings: string[]
}> {
  const root = resolve(workspaceRoot)
  const seeds: string[] = []
  const warnings: string[] = []
  const changes: { file: string; content: string }[] = []
  async function collect(directory: string) {
    if (!existsSync(directory)) return
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name)
      if (entry.isDirectory() && !ignored.has(entry.name)) await collect(file)
      else if (entry.isFile() && allowed(file)) seeds.push(file)
    }
  }
  for (const year of years) await collect(join(root, year))
  if (!seeds.length) return { changes, warnings }

  function selectable(file: string) {
    if (!allowed(file)) return false
    const path = relative(root, file)
    const first = path.split(sep)[0]
    return !/^\d{4}$/.test(first) || years.includes(first)
  }
  function finalPath(file: string) {
    for (const [oldPath, newPath] of renames) {
      if (file === oldPath || file.startsWith(`${oldPath}${sep}`))
        return newPath + file.slice(oldPath.length)
    }
    return file
  }
  function specifierFor(file: string, target: string) {
    const path = relative(dirname(finalPath(file)), finalPath(target))
      .split(sep)
      .join('/')
    return path.startsWith('.') ? path : `./${path}`
  }

  // Virtual configs let the compiler resolve legacy extensionless ESM imports
  // without touching the user's config, including configs with paths/extends.
  const configs = new Map<string, string>()
  const groups = new Map<string, string[]>()
  for (const file of seeds) {
    let directory = dirname(file)
    let config: string | undefined
    while (true) {
      const candidate = join(directory, 'tsconfig.json')
      if (isFile(candidate)) {
        config = candidate
        break
      }
      if (directory === root || dirname(directory) === directory) break
      directory = dirname(directory)
    }
    const virtual = join(
      config ? dirname(config) : root,
      '.aockit-import-migration.json'
    )
    const files = groups.get(virtual) ?? []
    files.push(file)
    groups.set(virtual, files)
    configs.set(
      virtual,
      JSON.stringify({
        ...(config ? { extends: config } : {}),
        compilerOptions: {
          module: 'ESNext',
          moduleResolution: 'Bundler',
          allowJs: true,
          allowImportingTsExtensions: true,
          noEmit: true
        },
        files,
        include: []
      })
    )
  }
  const api = new API({
    cwd: root,
    fs: {
      fileExists: (file) => configs.has(file) || undefined,
      readFile: (file) => configs.get(file)
    }
  })
  try {
    const snapshot = api.updateSnapshot({ openProjects: [...configs.keys()] })
    try {
      const visited = new Set<string>()
      for (const [config, files] of groups) {
        const project = snapshot.getProject(config)
        if (!project) {
          warnings.push(`Could not load TypeScript project for ${config}.`)
          continue
        }
        const checker = project.checker
        const parsedOptions = api.parseConfigFile(config).options
        const pathsBase =
          typeof parsedOptions.pathsBasePath === 'string'
            ? parsedOptions.pathsBasePath
            : dirname(config)
        const queue = [...files]
        for (const file of queue) {
          if (visited.has(file) || !selectable(file)) continue
          visited.add(file)
          const source = project.program.getSourceFile(file)
          if (!source) continue
          if (project.program.getSyntacticDiagnostics(file).length) {
            warnings.push(
              `${file}: invalid TypeScript syntax; imports left unchanged.`
            )
            continue
          }
          const edits: Edit[] = []
          const insert = (start: number, text: string) =>
            edits.push({ start, end: start, text })
          const warn = (specifier: string, reason: string) =>
            warnings.push(
              `${file}: ${reason} local import ${JSON.stringify(specifier)}; left unchanged.`
            )

          function resolveTarget(
            literal: ast.StringLiteral | ast.NoSubstitutionTemplateLiteral
          ) {
            const specifier = literal.text
            const local = specifier.startsWith('.') || isAbsolute(specifier)
            const moduleSymbol = checker.getSymbolAtLocation(literal)
            const compilerTarget = moduleSymbol?.declarations[0]?.path
            const paths = project?.compilerOptions.paths ?? {}
            const alias = Object.keys(paths).find((pattern) => {
              const [prefix, suffix] = pattern.split('*')
              return suffix === undefined
                ? pattern === specifier
                : specifier.startsWith(prefix) && specifier.endsWith(suffix)
            })
            let target: string | undefined
            if (local || alias) {
              const [prefix, suffix] = alias?.split('*') ?? []
              const capture =
                suffix === undefined
                  ? ''
                  : specifier.slice(
                      prefix.length,
                      specifier.length - suffix.length
                    )
              const bases = local
                ? [resolve(dirname(file), specifier)]
                : paths[alias as string].map((path) =>
                    resolve(pathsBase, path.replace('*', capture))
                  )
              const candidates = [...new Set(bases.flatMap(existingTargets))]
              if (candidates.length > 1) {
                warn(specifier, 'Ambiguous')
                return
              }
              target = candidates[0]
              // Only rewrite aliases when the compiler confirms the same file.
              if (!local && target !== compilerTarget) {
                warn(specifier, 'Unresolved')
                return
              }
            } else {
              return moduleSymbol ? specifier : undefined
            }
            if (!target) {
              warn(specifier, 'Unresolved')
              return
            }
            if (!allowed(target)) return
            if (
              compilerTarget &&
              target !== compilerTarget &&
              extname(target).endsWith('ts')
            ) {
              warn(specifier, 'Ambiguous')
              return
            }
            queue.push(target)
            const replacement = specifierFor(file, target)
            if (replacement !== specifier) {
              const quote = source?.text[literal.getStart()]
              const escaped = replacement
                .replaceAll('\\', '\\\\')
                .replaceAll(quote ?? "'", `\\${quote ?? "'"}`)
              edits.push({
                start: literal.getStart() + 1,
                end: literal.end - 1,
                text: escaped
              })
            }
            // TS intentionally substitutes TS for .js during checking. A real JS
            // target wins at runtime, so do not infer its types from that substitute.
            return compilerTarget === target ? replacement : undefined
          }

          function typeOnly(node: ast.Node) {
            let symbol = checker.getSymbolAtLocation(node)
            if (!symbol) return false
            if (symbol.flags & SymbolFlags.Alias)
              symbol = checker.getAliasedSymbol(symbol)
            return (
              !(
                checker.isUnknownSymbol(symbol) ||
                symbol.flags & SymbolFlags.Value
              ) && !!(symbol.flags & SymbolFlags.Type)
            )
          }

          function visit(node: ast.Node) {
            if (
              ast.isImportDeclaration(node) &&
              ast.isStringLiteral(node.moduleSpecifier)
            ) {
              const target = resolveTarget(node.moduleSpecifier)
              const clause = node.importClause
              if (
                target &&
                extname(file).endsWith('ts') &&
                clause &&
                clause.phaseModifier === undefined
              ) {
                const bindings = clause.namedBindings
                const named =
                  bindings && ast.isNamedImports(bindings)
                    ? bindings.elements
                    : []
                const defaultType = clause.name && typeOnly(clause.name)
                const allType =
                  (!bindings || ast.isNamedImports(bindings)) &&
                  named.every(
                    (element) => element.isTypeOnly || typeOnly(element.name)
                  )
                if (
                  defaultType &&
                  allType &&
                  !named.some((element) => element.isTypeOnly)
                ) {
                  insert(node.getStart() + 'import'.length, ' type')
                } else {
                  for (const element of named) {
                    if (!element.isTypeOnly && typeOnly(element.name))
                      insert(element.getStart(), 'type ')
                  }
                  if (defaultType && bindings) {
                    const name = clause.name as ast.Identifier
                    const newline = source?.text.includes('\r\n')
                      ? '\r\n'
                      : '\n'
                    const lineStart =
                      source?.text.lastIndexOf('\n', node.getStart() - 1) ?? -1
                    const leading =
                      source?.text.slice(lineStart + 1, node.getStart()) ?? ''
                    const indent = leading.trim() ? '' : leading
                    const quote =
                      source?.text[node.moduleSpecifier.getStart()] ?? "'"
                    const specifier = target
                    const escaped = specifier
                      .replaceAll('\\', '\\\\')
                      .replaceAll(quote, `\\${quote}`)
                    insert(
                      node.getStart(),
                      `import type ${name.text} from ${quote}${escaped}${quote}${newline}${indent}`
                    )
                    edits.push({
                      start: name.getStart(),
                      end: name.end,
                      text: ''
                    })
                    const scanner = ast.createScanner(
                      true,
                      ast.LanguageVariant.Standard,
                      source?.text,
                      name.end
                    )
                    if (scanner.scan() === ast.SyntaxKind.CommaToken)
                      edits.push({
                        start: scanner.getTokenStart(),
                        end: scanner.getTokenEnd(),
                        text: ''
                      })
                  }
                }
              }
            } else if (
              ast.isExportDeclaration(node) &&
              node.moduleSpecifier &&
              ast.isStringLiteral(node.moduleSpecifier)
            ) {
              const target = resolveTarget(node.moduleSpecifier)
              if (
                target &&
                extname(file).endsWith('ts') &&
                !node.isTypeOnly &&
                node.exportClause &&
                ast.isNamedExports(node.exportClause)
              ) {
                for (const element of node.exportClause.elements) {
                  if (!element.isTypeOnly && typeOnly(element.name))
                    insert(element.getStart(), 'type ')
                }
              }
            } else if (
              ast.isCallExpression(node) &&
              node.expression.kind === ast.SyntaxKind.ImportKeyword &&
              node.arguments.length &&
              (ast.isStringLiteral(node.arguments[0]) ||
                ast.isNoSubstitutionTemplateLiteral(node.arguments[0]))
            ) {
              resolveTarget(node.arguments[0])
            }
            node.forEachChild(visit)
          }
          visit(source)
          let content = source.text
          for (const edit of edits.sort((a, b) => b.start - a.start))
            content =
              content.slice(0, edit.start) + edit.text + content.slice(edit.end)
          if (content !== source.text) changes.push({ file, content })
        }
      }
    } finally {
      snapshot.dispose()
    }
  } finally {
    api.close()
  }
  return { changes, warnings }
}
