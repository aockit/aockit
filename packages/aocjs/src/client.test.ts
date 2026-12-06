import { once } from 'node:events'
import { createServer as httpServer } from 'node:http'
import { type AddressInfo, connect, createServer as tcpServer } from 'node:net'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Client } from './client'
import { ClientErrors, getDayCount, SubmitErrors } from './types'

beforeEach(() => {
  vi.stubEnv('AOC_PROXY', '')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('returns only part two, and distinguishes a locked puzzle from unrelated HTML', async () => {
  const client = new Client({ session: 'fixture' })
  const part1 =
    '<article class="day-desc"><h2>--- Day 1: Fixture ---</h2><p>First statement.</p></article>'
  const part2 =
    '<article data-test="two" class="day-desc"><h2>--- Part Two ---</h2><p>Second &amp; final statement.</p></article>'
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        `<main>${part1}<p>Your puzzle answer was <code>secret</code>.</p>${part2}<form>Submit</form></main>`
      )
  )
  expect(await client.getPart2('2026', '1')).toEqual({ ok: true, value: part2 })
  vi.stubGlobal('fetch', async () => new Response(`<main>${part1}</main>`))
  expect(await client.getPart2('2026', '1')).toEqual({
    ok: false,
    errors: [ClientErrors.Part2Locked]
  })
  vi.stubGlobal('fetch', async () => new Response('<main>Maintenance</main>'))
  const result = await client.getPart2('2026', '1')
  expect(result.ok).toBe(false)
  expect(result.errors).not.toContain(ClientErrors.Part2Locked)
})

it('returns a useful transport error without exposing proxy credentials', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockRejectedValue(
        new TypeError('fetch failed: http://user:secret@proxy.invalid')
      )
  )
  const client = new Client({ session: 'fixture' })
  const result = await client.submit('2026', '1', 1, '42')
  expect(result).toEqual({
    ok: false,
    errors: [
      ClientErrors.SubmissionError,
      'Could not reach Advent of Code. Check your connection and AOC_PROXY.'
    ]
  })
})

it.each([
  [
    "That's not the right answer. Please wait <em>one minute</em> before trying again.",
    SubmitErrors.IncorrectAnswer,
    60_000
  ],
  [
    'You gave an answer too recently; you have 2m 37s left to wait.',
    SubmitErrors.TooSoon,
    157_000
  ]
])(
  'reports the server cooldown for %s',
  async (body, message, retryAfterMs) => {
    vi.stubGlobal(
      'fetch',
      async () => new Response(`<main><article>${body}</article></main>`)
    )
    const client = new Client({ session: 'fixture' })
    expect(await client.submit('2024', '2', 1, '-42')).toEqual({
      ok: false,
      errors: [message],
      retryAfterMs
    })
  }
)

it('reads calendar star classes regardless of attribute order', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(`<a href="/auth/logout">Log out</a>
    <main><pre class="calendar calendar-long">
    <a class="calendar-day calendar-complete" href="/2025/day/1">1</a>
    <a href='/2025/day/2' class='calendar-day calendar-verycomplete'>2</a>
    <a href="/2025/day/3" class="calendar-day">3</a>
    <a href="/2024/day/25" class="calendar-verycomplete">25</a>
    </pre></main>`)
  )
  const client = new Client({ session: 'fixture' })
  expect(await client.getCalendar('2025')).toEqual({
    ok: true,
    value: { '1': 1, '2': 2, '3': 0 }
  })
  expect(getDayCount(2024)).toBe(25)
  expect(getDayCount(2025)).toBe(12)
})

it('decodes accepted answers and recognizes the final completion star without a second answer', async () => {
  const client = new Client({ session: 'fixture' })
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(`<a href="/auth/logout">Log out</a><main>
    <article><h2>--- Day 12: A Puzzle ---</h2></article>
    <p>Your puzzle answer was <code>A&amp;B&#x3C;C</code>.</p>
    <p class="day-success">Both parts of this puzzle are complete!</p></main>`)
  )
  expect(await client.getDayProgress('2025', '12')).toEqual({
    ok: true,
    value: { stars: 2, answers: ['A&B<C'] }
  })
})

it('rejects login pages and unrelated authenticated HTML instead of clearing stars', async () => {
  const client = new Client({ session: 'fixture' })
  vi.stubGlobal('fetch', async () => new Response('<main>Please log in</main>'))
  expect((await client.getCalendar('2025')).ok).toBe(false)
  expect((await client.getDayProgress('2025', '1')).ok).toBe(false)
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response('<a href="/auth/logout">Log out</a><main>Maintenance</main>')
  )
  expect((await client.getCalendar('2025')).ok).toBe(false)
  expect((await client.getDayProgress('2025', '1')).ok).toBe(false)
})

it.each(['http:', 'socks5:', 'socks5h:'])(
  'routes reads and answer posts through %s without changing other fetches',
  async (protocol) => {
    const nativeFetch = globalThis.fetch
    const proxied = new Set<number>()
    const origin = httpServer(async (request, response) => {
      if (
        !proxied.has(request.socket.remotePort!) ||
        request.headers.cookie !== 'session=fixture'
      ) {
        response.writeHead(403).end()
        return
      }
      let body = ''
      for await (const chunk of request) body += chunk
      if (request.method === 'GET' && request.url === '/2024/day/2/input')
        response.end('proxied input\n')
      else if (
        request.method === 'POST' &&
        request.url === '/2024/day/2/answer' &&
        body === 'level=2&answer=-42'
      )
        response.end("<main>That's the right answer!</main>")
      else response.writeHead(400).end()
    })
    origin.listen(0, '127.0.0.1')
    await once(origin, 'listening')
    const originPort = (origin.address() as AddressInfo).port
    const proxy = tcpServer((socket) => {
      let buffer = Buffer.alloc(0)
      let greeted = false
      const onData = (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk])
        if (protocol !== 'http:') {
          if (!greeted) {
            if (buffer.length < 2 || buffer.length < 2 + buffer[1]) return
            buffer = buffer.subarray(2 + buffer[1])
            socket.write(Buffer.from([5, 0]))
            greeted = true
          }
          if (buffer.length < 5) return
          const length =
            buffer[3] === 1 ? 10 : buffer[3] === 4 ? 22 : 7 + buffer[4]
          if (buffer.length < length) return
          buffer = buffer.subarray(length)
        } else {
          const end = buffer.indexOf('\r\n\r\n')
          if (end < 0) return
          if (!buffer.toString().startsWith('CONNECT ')) {
            socket.destroy()
            return
          }
          buffer = buffer.subarray(end + 4)
        }
        socket.off('data', onData)
        socket.pause()
        const target = connect(originPort, '127.0.0.1', () => {
          proxied.add(target.localPort!)
          socket.write(
            protocol === 'http:'
              ? 'HTTP/1.1 200 Connection Established\r\n\r\n'
              : Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0])
          )
          if (buffer.length) target.write(buffer)
          socket.pipe(target).pipe(socket)
          socket.resume()
        })
        target.on('error', () => socket.destroy())
        socket.on('close', () => target.destroy())
      }
      socket.on('error', () => socket.destroy())
      socket.on('data', onData)
    })
    proxy.listen(0, '127.0.0.1')
    await once(proxy, 'listening')
    vi.stubEnv(
      'AOC_PROXY',
      `${protocol}//127.0.0.1:${(proxy.address() as AddressInfo).port}`
    )
    // Replace only the external origin; keep the real fetch and proxy transport.
    vi.stubGlobal('fetch', (url: string, options?: RequestInit) =>
      nativeFetch(
        `http://127.0.0.1:${originPort}${new URL(url).pathname}`,
        options
      )
    )
    const client = new Client({ session: 'fixture' })
    try {
      expect(await client.getInput('2024', '2')).toEqual({
        ok: true,
        value: 'proxied input\n'
      })
      expect(await client.submit('2024', '2', 2, '-42')).toEqual({
        ok: true,
        value: true
      })
      expect(
        (await nativeFetch(`http://127.0.0.1:${originPort}/2024/day/2/input`))
          .status
      ).toBe(403)
      await expect(
        client.getInput('2024', '2', AbortSignal.abort())
      ).rejects.toHaveProperty('name', 'AbortError')
    } finally {
      await client.close()
      origin.closeAllConnections()
      await Promise.all([
        new Promise<void>((resolve) => origin.close(() => resolve())),
        new Promise<void>((resolve) => proxy.close(() => resolve()))
      ])
    }
  }
)

it.each([
  'not a URL',
  'ftp://user:secret@proxy.invalid',
  'http://user:secret@proxy.invalid:99999'
])(
  'rejects malformed or unsupported proxy configuration without exposing credentials',
  (proxy) => {
    vi.stubEnv('AOC_PROXY', proxy)
    expect(() => new Client({ session: 'fixture' })).toThrow(
      'AOC_PROXY must be a valid HTTP, HTTPS, or SOCKS5 proxy URL.'
    )
  }
)
