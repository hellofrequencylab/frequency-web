#!/usr/bin/env node
// PERF-044: under Frequency a Google map waits for the window load event and an idle moment, not only
// for its box to near the viewport, so map scripts and tiles never race a page's largest paint.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const hook = read('components/maps/use-near-viewport.ts')
const canvas = read('components/maps/google-canvas.tsx')
const bad = []
if (!/window\.addEventListener\('load', schedule, \{ once: true \}\)/.test(hook)) bad.push('the map gate does not wait for the window load event')
if (!/document\.readyState === 'complete'/.test(hook)) bad.push('a map on an already-loaded page would never build')
if (!/requestIdleCallback\(run, \{ timeout: IDLE_TIMEOUT_MS \}\)/.test(hook)) bad.push('the map does not wait for an idle moment (with a timeout) after load')
if (!/return near && loaded/.test(hook)) bad.push('the hook still returns true on viewport alone')
if (!/useState\(\(\) => !gated\(\)\)[\s\S]{0,80}useState\(\(\) => !gated\(\)\)/.test(hook)) bad.push('DAWN (ungated) no longer builds on mount')
if (!/useNearViewport\(containerRef\)/.test(canvas)) bad.push('the Google canvas no longer goes through the gate')
if (bad.length) {
  console.error(`PERF-044 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-044 ok: Google maps build after the page has loaded and gone idle, not alongside its largest paint')
