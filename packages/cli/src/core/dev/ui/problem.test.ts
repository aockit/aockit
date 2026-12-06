import { stripVTControlCharacters } from 'node:util'
import { expect, it } from 'vitest'
import { renderProblem } from './problem'

it.each([32, 80])(
  'renders readable, safe statements at %s columns',
  (width) => {
    const html = `<main>
    <article class="day-desc"><h2>--- Day 1: A &amp; B ---</h2>
    <p>Read <em>every</em> value, then use <code>x &lt; 10</code>.</p>
    <pre><code>  10  20\n   3   <em>4</em>\n</code></pre>
    <ul><li>First long instruction that wraps across multiple lines.</li><li>Second instruction.</li></ul>
    <p>See <a href="/2026/day/1">the puzzle</a>. &#27;[2JStill visible.</p></article>
    <p>Your puzzle answer was <code>private answer</code>.</p>
    <article class="day-desc"><h2>--- Part Two ---</h2><p>Count <strong>all</strong> values.</p></article>
    <form>Answer submission</form>
  </main>`
    const statements = renderProblem(html, width)
    expect(statements).toHaveLength(2)
    const plain = statements.map((lines) => lines.map(stripVTControlCharacters))
    expect(plain[0].join('\n')).toContain('A & B')
    expect(plain[0].map((line) => line.trimEnd())).toContain('      10  20')
    expect(plain[0].map((line) => line.trimEnd())).toContain('       3   4')
    expect(plain[0].join(' ')).toContain('x < 10')
    expect(plain[1].join('\n')).toContain('Count all values.')
    expect(plain.flat().join('\n')).not.toMatch(
      /private answer|Answer submission/
    )
    expect(statements.flat().join('\n')).not.toContain('\x1b[2J')
    for (const line of plain.flat())
      expect(line.length).toBeLessThanOrEqual(width)
  }
)
