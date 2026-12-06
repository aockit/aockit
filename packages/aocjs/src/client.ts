import defu from 'defu'
import { decodeHTML } from 'entities'
import { ProxyAgent } from 'undici'
import {
  ClientErrors,
  type ClientOptions,
  type DayProgress,
  error,
  type Leaderboard,
  ok,
  type Result,
  SubmitErrors
} from './types'

function getRetryAfterMs(text: string) {
  const wait =
    /(?:please wait\s+([^.!]+?)\s+before|you have\s+([^.!]+?)\s+left to wait)/i.exec(
      text
    )
  if (!wait) return undefined
  const words = [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten'
  ]
  const matches = (wait[1] ?? wait[2]).matchAll(
    /(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(seconds?|minutes?|hours?|days?|[smhd])\b/gi
  )
  const units = { s: 1, m: 60, h: 3600, d: 86400 }
  let seconds = 0
  for (const [, count, unit] of matches) {
    const amount = Number(count)
    seconds +=
      (Number.isNaN(amount) ? words.indexOf(count.toLowerCase()) : amount) *
      units[unit[0].toLowerCase() as keyof typeof units]
  }
  return seconds > 0 ? seconds * 1000 : undefined
}

export class Client {
  private session: string
  private 'user-agent'?: string = 'aocjs (https://npmjs.com/package/aocjs)'
  private proxy?: ProxyAgent

  constructor(options: ClientOptions & { logger?: (message: string) => void }) {
    this.session = options.session
    if (options['user-agent']) this['user-agent'] = options['user-agent']
    const proxy = process.env.AOC_PROXY?.trim()
    if (proxy) {
      try {
        const url = new URL(proxy)
        if (url.protocol === 'socks5h:') url.protocol = 'socks5:'
        if (!['http:', 'https:', 'socks5:'].includes(url.protocol))
          throw new Error()
        this.proxy = new ProxyAgent(url.href)
      } catch {
        throw new Error(
          'AOC_PROXY must be a valid HTTP, HTTPS, or SOCKS5 proxy URL.'
        )
      }
    }
  }

  public async close(): Promise<void> {
    await this.proxy?.close()
  }

  /**
   * Internal fetcher with improved error handling
   */
  public async fetcher(
    path: string,
    _options?: RequestInit
  ): Promise<Result<Response>> {
    if (!this.session) {
      return error('Session cookie is required')
    }

    const options = defu(_options, {
      headers: {
        Cookie: `session=${this.session}`,
        'User-Agent': this['user-agent']!
      }
    })

    const requestOptions = { ...options, dispatcher: this.proxy }
    let request: Response
    try {
      request = await fetch(`https://adventofcode.com/${path}`, requestOptions)
    } catch {
      // Cancellation remains observable by callers; transport failures use Result.
      options.signal?.throwIfAborted()
      return error(
        'Could not reach Advent of Code. Check your connection and AOC_PROXY.'
      )
    }

    if (!request.ok) {
      const errorMessage = `Network request failed: ${request.status} ${request.statusText}`
      return error(errorMessage)
    }

    return ok(request)
  }

  /**
   * Get a puzzle's input.
   *
   * @param year Advent of Code year.
   * @param day Advent of Code year's puzzle day.
   */
  public async getInput(year: string, day: string, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(15_000)
    const request = await this.fetcher(`${year}/day/${day}/input`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })

    if (!request.ok) {
      return error("Couldn't get input", ...request.errors)
    }

    return ok(await request.value.text())
  }

  /**
   * Gets your specified private leaderboard.
   * @param year Advent of Code year.
   * @param id Your leaderboard id.
   * @param [sorted=false] If true, returns a sorted array of leaderboard members by stars.
   */
  public async getLeaderboard<const T extends boolean = false>(
    year: string,
    id: string,
    sorted?: T
  ): Promise<
    Result<T extends true ? Array<Leaderboard['members'][string]> : Leaderboard>
  > {
    const request = await this.fetcher(
      `${year}/leaderboard/private/view/${id}.json`
    )

    if (!request.ok) {
      return error("Couldn't get leaderboard", ...request.errors)
    }

    if (request.value.status === 302) {
      const errorMessage = `Cannot access leaderboard: Year ${year}, ID ${id}. Does the leaderboard exist or do you have access?`
      return error(errorMessage)
    }

    const data = (await request.value.json()) as Leaderboard

    if (sorted) {
      return ok(
        Object.values(data.members).sort(
          (a, b) =>
            b.stars - a.stars ||
            b.local_score - a.local_score ||
            b.global_score - a.global_score
        )
      ) as Result<
        T extends true ? Array<Leaderboard['members'][string]> : Leaderboard
      >
    }

    return ok(data) as Result<
      T extends true ? Array<Leaderboard['members'][string]> : Leaderboard
    >
  }

  /**
   * Get a puzzle's problem.
   *
   * @param year Advent of Code year.
   * @param day Advent of Code year's puzzle day.
   * @param raw If true, returns the raw HTML of the problem.
   */
  public async getProblem(
    year: string,
    day: string,
    raw?: boolean,
    signal?: AbortSignal
  ): Promise<Result<string>> {
    const request = await this.fetcher(`${year}/day/${day}`, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000)
    })

    if (!request.ok) {
      return error("Couldn't get problem", ...request.errors)
    }

    const html = await request.value.text()

    if (raw) {
      return ok(html)
    }

    const mainElement = this.getMainElementHtml(html)

    if (!mainElement.ok) {
      return error(ClientErrors.MainElementError, ...mainElement.errors)
    }

    return ok(mainElement.value)
  }

  /** Get the part-two statement HTML, or an error if part one is not complete. */
  public async getPart2(
    year: string,
    day: string,
    signal?: AbortSignal
  ): Promise<Result<string>> {
    const problem = await this.getProblem(year, day, false, signal)
    if (!problem.ok) return problem
    const articles = [
      ...problem.value.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)
    ].filter(([article]) =>
      /\bclass=["'][^"']*\bday-desc\b[^"']*["']/.test(article)
    )
    if (!articles.length)
      return error('Could not find the Advent of Code puzzle')
    if (!articles[1]) return error(ClientErrors.Part2Locked)
    return ok(articles[1][0])
  }

  /**
   * Get the main element HTML from a response.
   *
   * @param html Response HTML.
   */
  public getMainElementHtml(html: string): Result<string> {
    const match = /<main\b[^>]*>(.*)<\/main>/s.exec(html)
    if (!match) {
      return error(ClientErrors.MainElementError)
    }
    return ok(match[1])
  }

  /** Read released days and their star counts from the authenticated calendar. */
  public async getCalendar(
    year: string,
    signal?: AbortSignal
  ): Promise<Result<Record<string, number>>> {
    const request = await this.fetcher(year, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000)
    })
    if (!request.ok) return error('Could not read calendar', ...request.errors)
    const html = await request.value.text()
    if (!html.includes('/auth/logout')) return error(SubmitErrors.Unidentified)
    const main = this.getMainElementHtml(html)
    if (!main.ok) return main
    if (!/class=["'](?:[^"']*\s)?calendar(?:\s[^"']*)?["']/.test(main.value))
      return error('Could not find the Advent of Code calendar')
    const days: Record<string, number> = {}
    for (const match of main.value.matchAll(/<a\b([^>]*)>/g)) {
      const href = /\bhref=["']([^"']+)["']/.exec(match[1])?.[1]
      const path = href && new RegExp(`^/${year}/day/(\\d+)$`).exec(href)
      if (!path) continue
      const classes =
        /\bclass=["']([^"']*)["']/.exec(match[1])?.[1].split(/\s+/) ?? []
      days[path[1]] = classes.includes('calendar-verycomplete')
        ? 2
        : classes.includes('calendar-complete')
          ? 1
          : 0
    }
    return ok(days)
  }

  /** Read accepted answers and stars, including the final day's completion star. */
  public async getDayProgress(
    year: string,
    day: string,
    signal?: AbortSignal
  ): Promise<Result<DayProgress>> {
    const request = await this.fetcher(`${year}/day/${day}`, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000)
    })
    if (!request.ok)
      return error('Could not read puzzle progress', ...request.errors)
    const html = await request.value.text()
    if (!html.includes('/auth/logout')) return error(SubmitErrors.Unidentified)
    const main = this.getMainElementHtml(html)
    if (!main.ok) return main
    if (!main.value.includes(`--- Day ${Number(day)}:`))
      return error('Could not find the Advent of Code puzzle')
    const answers = [
      ...main.value.matchAll(/Your puzzle answer was <code>([^<]*)<\/code>/g)
    ].map((match) => decodeHTML(match[1]))
    if (answers.length > 2) return error('Unexpected accepted-answer count')
    return ok({
      answers,
      stars: main.value.includes('Both parts of this puzzle are complete!')
        ? 2
        : answers.length
    })
  }

  /**
   * Submits a solution to the server.
   *
   * @param year Advent of Code year.
   * @param day Advent of Code year's puzzle day.
   * @param part Part of the puzzle to submit.
   * @param solution Solution to the puzzle.
   */
  public async submit(
    year: string,
    day: string,
    part: 1 | 2,
    solution: string
  ): Promise<Result<true>> {
    const request = await this.fetcher(`${year}/day/${day}/answer`, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        level: part.toString(),
        answer: solution
      })
    })

    if (!request.ok) {
      return error(ClientErrors.SubmissionError, ...request.errors)
    }

    const text = await request.value.text()
    const response = this.getMainElementHtml(text)

    if (!response.ok) {
      return error(ClientErrors.MainElementError, ...response.errors)
    }

    const responseText = response.value.replace(/<[^>]*>/g, '')

    if (responseText.includes("That's the right answer!")) return ok(true)

    if (responseText.includes(SubmitErrors.IncorrectAnswer))
      return {
        ...error(SubmitErrors.IncorrectAnswer),
        retryAfterMs: getRetryAfterMs(responseText)
      }

    if (responseText.includes(SubmitErrors.TooSoon))
      return {
        ...error(SubmitErrors.TooSoon),
        retryAfterMs: getRetryAfterMs(responseText)
      }

    if (responseText.includes("You don't seem to be solving the right level."))
      return error(SubmitErrors.NotSolvingTheRightLevel)

    if (responseText.includes('To play, please identify yourself'))
      return error(SubmitErrors.Unidentified)

    return error(ClientErrors.SubmissionError)
  }
}

export default Client
