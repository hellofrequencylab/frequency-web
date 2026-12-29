import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
await import(pathToFileURL(resolve('scripts/probe-ts.mjs')).href)
const routes = await import(pathToFileURL(resolve('lib/nav/public-detail-routes.ts')).href)
for (const path of ['/events/demo/seat/key', '/events/demo/ticket/id.signature']) {
  assert.ok(routes.isAnonPublicDetail(path), path)
  assert.ok(!routes.PUBLIC_DETAIL_PATTERNS.some(re => re.test(path)), path)
}
for (const path of ['/events/manage/seat/key', '/events/demo/ticket', '/events/demo/seat/key/extra']) {
  assert.ok(!routes.isAnonPublicDetail(path), path)
}
