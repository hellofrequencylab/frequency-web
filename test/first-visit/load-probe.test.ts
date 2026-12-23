import { describe, expect, it, vi } from 'vitest'
import { findBrowser, parseArgs, planProbe, runProbe, VIEWPORTS } from './load-probe.mjs'

const plan = (...args: string[]) => planProbe(parseArgs(args))

describe('load probe plan', () => {
  it('is a dry run unless told to run', async () => {
    const network = vi.fn()
    const result = await runProbe(plan('--base', 'http://localhost:3100', '--path', '/events'), { fetch: network })
    expect(result).toMatchObject({ ok: true, dryRun: true, plan: { pages: ['http://localhost:3100/events'] } })
    expect(network).not.toHaveBeenCalled()
  })

  it('measures a phone and a desktop width', () => {
    expect(VIEWPORTS.map((v: { width: number }) => v.width)).toEqual([390, 1280])
  })

  it.each([
    [['--base', 'https://app.example.test'], /only a local build/],
    [['--base', 'http://10.0.0.5:3100'], /only a local build/],
    [['--base', 'ftp://localhost'], /http or https/],
    [[], /give a base URL/],
    [['--base', 'http://localhost:3100/events'], /as an origin/],
    [['--base', 'http://localhost:3100', '--path', '/q/door1'], /records or changes/],
    [['--base', 'http://localhost:3100', '--path', '/api/v1/devices/scan'], /records or changes/],
    [['--base', 'http://localhost:3100', '--path', '//elsewhere.example.test/'], /not a path/],
  ])('refuses %j', async (args, reason) => {
    const network = vi.fn()
    const result = await runProbe(plan(...args, '--run'), { fetch: network })
    expect(result.ok).toBe(false)
    expect(result.problems.join(' ')).toMatch(reason)
    expect(network).not.toHaveBeenCalled()
  })

  it('accepts the loopback names', () => {
    for (const base of ['http://127.0.0.1:3100', 'http://[::1]:3100', 'http://app.localhost:3100']) expect(plan('--base', base).ok).toBe(true)
    expect(() => parseArgs(['--write'])).toThrow(/unknown argument/)
  })
})

describe('load probe run', () => {
  const html = '<html><head><link rel="stylesheet" href="/a.css"><script src="/a.js"></script></head><body><h1>Sample Studio</h1><p>Open evening</p><img src="/x.png"></body></html>'

  it('reads cold then warm by GET only, and says plainly when rendering is blocked', async () => {
    const calls: [string, RequestInit][] = []
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init])
      return new Response(html, { headers: { 'content-type': 'text/html' } })
    })
    let t = 0
    const result = await runProbe(plan('--base', 'http://localhost:3100', '--run'), {
      fetch, now: () => (t += 5), findBrowser: async () => ({ ok: false, reason: 'no browser; not downloaded' }),
    })
    expect(calls.map(([u, i]) => `${i.method} ${u}`)).toEqual(['GET http://localhost:3100/', 'GET http://localhost:3100/'])
    expect(result.pages![0]).toMatchObject({
      http: { cold: { status: 200, ms: 5, h1: 1, scripts: 1, styles: 1, images: 1, textChars: 'Sample Studio Open evening'.length } },
      rendered: { blocked: 'no browser; not downloaded' },
    })
  })

  it('renders each width cold and warm in its own context, and blocks writes and other origins', async () => {
    const routes: { method: string; url: string; abort: () => void; cont: () => void }[] = []
    const contexts: { width: number }[] = []
    const page = {
      on: () => {}, close: async () => {},
      goto: async () => ({ status: () => 200 }),
      evaluate: async () => ({ textChars: 40, h1: 1, overflowX: false }),
    }
    const browser = {
      close: vi.fn(async () => {}),
      newContext: async ({ viewport }: { viewport: { width: number } }) => {
        contexts.push(viewport)
        return {
          route: async (_p: string, handler: (r: unknown) => void) => {
            for (const [method, url] of [['GET', 'http://localhost:3100/a.js'], ['POST', 'http://localhost:3100/api/x'], ['GET', 'https://tracker.example.test/p']]) {
              const entry = { method, url, abort: vi.fn(), cont: vi.fn() }
              routes.push(entry)
              handler({ request: () => ({ method: () => method, url: () => url }), abort: entry.abort, continue: entry.cont })
            }
          },
          newPage: async () => page,
          close: async () => {},
        }
      },
    }
    const result = await runProbe(plan('--base', 'http://localhost:3100', '--run'), {
      fetch: async () => new Response(html), findBrowser: async () => ({ ok: true, chromium: { launch: async () => browser } }),
    })
    expect(contexts.map((c) => c.width)).toEqual([390, 1280])
    expect((result.pages![0]!.rendered as { viewport: string; cold: object; warm: object }[]).map((r) => [r.viewport, !!r.cold, !!r.warm])).toEqual([['phone', true, true], ['desktop', true, true]])
    expect(routes.filter((r) => vi.mocked(r.abort).mock.calls.length).map((r) => r.url)).toEqual(
      ['http://localhost:3100/api/x', 'https://tracker.example.test/p', 'http://localhost:3100/api/x', 'https://tracker.example.test/p'])
    expect(browser.close).toHaveBeenCalledTimes(1)
  })

  it('reports a missing browser without downloading one', async () => {
    const found = await findBrowser((async () => ({ chromium: { executablePath: () => '/nonexistent/chromium-0000/chrome' } })) as unknown as Parameters<typeof findBrowser>[0])
    expect(found).toEqual({ ok: false, reason: 'no browser at /nonexistent/chromium-0000/chrome; not downloaded' })
    expect((await findBrowser(async () => { throw new Error('missing') })).reason).toMatch(/not loadable/)
  })
})
