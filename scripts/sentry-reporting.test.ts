import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const fromProject = createRequire(resolve('package.json'))
const load = fromProject('./scripts/loaders/sentry-reporting.cjs')
const transform = (text: string, resourcePath = 'example.ts') =>
  load.call({ resourcePath }, text)
const sdk = '@sentry/nextjs'
const core = '@sentry/core'

describe('Node production Sentry reporting imports', () => {
  it('uses the exact same functions and scope as the installed SDK', () => {
    const next = fromProject(sdk)
    const shared = fromProject(core)
    for (const name of ['captureException', 'captureMessage', 'setTag', 'suppressTracing']) {
      expect(typeof next[name]).toBe('function')
      expect(shared[name]).toBe(next[name])
    }
    const client = { captureMessage: vi.fn(), captureException: vi.fn() }
    const original = next.getCurrentScope().getClient()
    const error = new Error('test')
    next.withScope((scope: { setClient: (client: unknown) => void }) => {
      scope.setClient(client)
      shared.captureMessage('test')
      shared.captureException(error)
    })
    expect(client.captureMessage.mock.calls[0][0]).toBe('test')
    expect(client.captureException.mock.calls[0][0]).toBe(error)
    expect(next.getCurrentScope().getClient()).toBe(original)
  })

  it.each([
    'app/global-error.tsx', 'lib/observability/tags.ts', 'lib/observability/cron-heartbeat.ts',
    'lib/maps/diagnostics.ts', 'lib/zaps.ts',
  ])('keeps calls, directives and import timing intact for %s', path => {
    const source = readFileSync(path, 'utf8')
    expect(transform(source, path)).toBe(source.replace("'@sentry/nextjs'", "'@sentry/core'"))
    expect(transform(source, path)).toContain("'@sentry/core'")
  })

  it('handles direct named imports without rewriting comments', () => {
    const input = '// "@sentry/nextjs"\nimport { suppressTracing as run } from "@sentry/nextjs"\nrun(fn)'
    expect(transform(input)).toBe(input.replace('from "@sentry/nextjs"', 'from "@sentry/core"'))
  })

  it.each([
    'instrumentation.ts', 'lib/observability/sentry.ts', 'lib/observability/sentry-client.ts',
    'sentry.server.config.ts', 'sentry.edge.config.ts',
  ])('preserves SDK setup in %s', path => {
    const source = readFileSync(path, 'utf8')
    expect(transform(source, path)).toBe(source)
  })

  it.each([
    'import * as S from "@sentry/nextjs"; S.captureException(e); S.init({})',
    'import * as S from "@sentry/nextjs"; capture(S)',
    'import * as S from "@sentry/nextjs"; S[key](e)',
    'import { captureMessage, init } from "@sentry/nextjs"',
    'export * from "@sentry/nextjs"',
    'import("@sentry/nextjs").then(s => s.init())',
    'import("@sentry/nextjs").then(s => s)',
    'import("@sentry/nextjs").then(({captureException}) => captureException(e))',
    'import("@sentry/nextjs").then(...args)',
    'import "@sentry/nextjs"',
    'const instance = await import("@sentry/nextjs")',
    'import * as S from "@sentry/nextjs"; S.captureMessage("bad syntax"',
  ])('leaves unsupported or mixed usage untouched (%s)', input => {
    expect(transform(input)).toBe(input)
  })
})
