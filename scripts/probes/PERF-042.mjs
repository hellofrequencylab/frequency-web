#!/usr/bin/env node
// PERF-042: photos already in storage get the PERF-012 web size (600 KB threshold, 2000 px, q82) by a
// dispatch-only job that keeps every original under _originals/ before it overwrites the file.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(new URL(`../../${p}`, import.meta.url)) ? readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8') : '')
const script = read('scripts/reencode-stored-photos.mjs')
const flow = read('.github/workflows/reencode-photos.yml')
const shrink = read('lib/library/image-shrink.ts')
const bad = []
if (!script) bad.push('no re-encode script')
const num = (src, re) => (src.match(re) || [])[1]
if (num(script, /MIN_BYTES = (\d+) \* 1024/) !== num(shrink, /WEB_SIZE_BYTES = (\d+) \* 1024/)) bad.push('threshold differs from WEB_SIZE_BYTES')
if (num(script, /MAX_DIM = (\d+)/) !== num(shrink, /WEB_MAX_DIM = (\d+)/)) bad.push('size differs from WEB_MAX_DIM')
if (!/store\.copy\(o\.path, `\$\{BACKUP\}\/\$\{o\.path\}`\)/.test(script) || script.indexOf('store.copy(') > script.indexOf('store.upload(')) bad.push('the original is not backed up before the overwrite')
if (!/already has a backup/.test(script)) bad.push('a second run could overwrite a backup')
if (!/const apply = args\.includes\('--apply'\)/.test(script)) bad.push('not a dry run by default')
if (/_next\/image/.test(script)) bad.push('uses the paid optimizer')
if (!/^on:\n  workflow_dispatch:/m.test(flow) || /^\s+(schedule|push|pull_request):/m.test(flow)) bad.push('the workflow is not dispatch-only')
if (bad.length) {
  console.error(`PERF-042 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-042 ok: stored photos can be re-saved at the upload web size, originals kept')
