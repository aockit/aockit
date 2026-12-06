import { DomUtils, parseDocument } from 'htmlparser2'
import wrapAnsi from 'wrap-ansi'
import { terminalText } from '../../utils'

type Node = ReturnType<typeof parseDocument>['children'][number]

// Glow's Glamour dark theme: github.com/charmbracelet/glamour/styles/dark.json
const style = (codes: string, text: string) => {
  const open = `\x1b[${codes}m`
  return `${open}${text.replaceAll('\x1b[0m', `\x1b[0m${open}`)}\x1b[0m`
}

function inline(node: Node, pre = false): string {
  if (node.type === 'text') {
    const text = terminalText(node.data)
    return pre ? text : text.replace(/\s+/g, ' ')
  }
  if (!('attribs' in node) || ['script', 'style'].includes(node.name)) return ''
  const text = node.children.map((child) => inline(child, pre)).join('')
  switch (node.name) {
    case 'em':
      return style(node.attribs.class === 'star' ? '1;38;5;228' : '3', text)
    case 'strong':
      return style('1', text)
    case 'code':
      return pre ? text : style('38;5;203;48;5;236', ` ${text} `)
    case 'a': {
      const href = terminalText(node.attribs.href ?? '')
      const url = href.startsWith('/')
        ? `https://adventofcode.com${href}`
        : href
      return `${style('1;38;5;35', text)}${/^https?:\/\//.test(url) ? ` ${style('4;38;5;30', `(${url})`)}` : ''}`
    }
    case 'br':
      return '\n'
    default:
      return text
  }
}

/** Render only puzzle articles, never forms, accepted answers, or page chrome. */
export function renderProblem(html: string, width: number): string[][] {
  const doc = parseDocument(html)
  const articles = DomUtils.findAll(
    (node) =>
      node.name === 'article' &&
      (node.attribs.class ?? '').split(/\s+/).includes('day-desc'),
    doc.children
  )
  const contentWidth = Math.max(1, width - 4)
  const wrap = (text: string, indent = '') =>
    wrapAnsi(text, Math.max(1, contentWidth - indent.length), {
      hard: true,
      trim: false
    })
      .split('\n')
      .map((line) => `  ${indent}${line}`)

  function blocks(nodes: Node[], depth = 0): string[] {
    const lines: string[] = []
    for (const node of nodes) {
      if (!('attribs' in node)) continue
      if (node.name === 'h2') {
        const title = inline(node).trim()
        lines.push(
          ...wrap(
            title.includes('--- Day ')
              ? style('1;38;5;228;48;5;63', ` ${title} `)
              : style('1;38;5;39', `## ${title}`)
          ),
          ''
        )
      } else if (node.name === 'pre') {
        const text = inline(node, true)
          .replaceAll('\t', '  ')
          .replace(/\n$/, '')
        const code = wrap(text, '  ')
        const size = Math.max(...code.map((line) => terminalText(line).length))
        lines.push(
          ...code.map(
            (line) =>
              `    ${style('38;5;252;48;5;236', line.slice(4) + ' '.repeat(size - terminalText(line).length))}`
          ),
          ''
        )
      } else if (node.name === 'ul' || node.name === 'ol') {
        lines.push(...blocks(node.children, depth + 1), '')
      } else if (node.name === 'li') {
        const children = node.children.filter(
          (child) => !('name' in child && ['ul', 'ol'].includes(child.name))
        )
        const text = children
          .map((child) => inline(child))
          .join('')
          .trim()
        const indent = '  '.repeat(Math.max(0, depth - 1))
        const rows = wrap(text, `${indent}  `)
        if (rows.length)
          rows[0] = `  ${indent}• ${rows[0].slice(4 + indent.length)}`
        lines.push(
          ...rows,
          ...blocks(
            node.children.filter(
              (child) => 'name' in child && ['ul', 'ol'].includes(child.name)
            ),
            depth
          )
        )
      } else if (node.name === 'p') {
        lines.push(...wrap(inline(node).trim()), '')
      } else if (!['script', 'style', 'form'].includes(node.name)) {
        lines.push(...blocks(node.children, depth))
      }
    }
    while (lines.at(-1) === '') lines.pop()
    return lines
  }

  return articles.map((article) => blocks(article.children))
}
