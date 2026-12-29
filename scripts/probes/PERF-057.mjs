import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const read = path => readFileSync(path, 'utf8')
const config = read('next.config.ts')
assert.match(config, /'production',\s*'node',[\s\S]*?sentry-reporting\.cjs/)
const load = createRequire(resolve('package.json'))('./scripts/loaders/sentry-reporting.cjs')
for (const path of ['app/global-error.tsx', 'lib/observability/cron-heartbeat.ts', 'lib/zaps.ts']) {
  const source = read(path)
  assert.equal(load.call({ resourcePath: path }, source), source.replace("'@sentry/nextjs'", "'@sentry/core'"), path)
}
for (const path of ['lib/observability/sentry.ts', 'lib/observability/sentry-client.ts', 'instrumentation.ts']) {
  const source = read(path)
  assert.equal(load.call({ resourcePath: path }, source), source, path)
}
