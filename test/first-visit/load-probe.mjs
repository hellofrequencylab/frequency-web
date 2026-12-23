#!/usr/bin/env node
// LOAD PROBE. Measures cold and warm loads of a running local build, by HTTP and, when a browser is
// installed, rendered at a phone and a desktop width. Read only: GET and HEAD only, nothing off the
// base origin, no path that records or changes anything. It never starts a server and never
// downloads a browser. Without --run it prints the plan and makes no request.
//
//   node test/first-visit/load-probe.mjs --base http://localhost:3100 --path / --path /events
//   node test/first-visit/load-probe.mjs --base http://localhost:3100 --path / --run

import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]

const LOOPBACK = /^(?:localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)$/i
/** Paths that record a scan, a click or a visit, or reach an API. A probe must not touch them. */
const SIDE_EFFECTS = /^\/(?:q|n|c|g|api|auth|scan|checkin|unsubscribe)(?:\/|$)/i

export function parseArgs(argv) {
  const opts = { base: null, paths: [], run: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--run') opts.run = true
    else if (arg === '--base') opts.base = argv[++i] ?? null
    else if (arg === '--path') opts.paths.push(argv[++i] ?? '')
    else throw new Error(`unknown argument: ${arg}`)
  }
  if (opts.paths.length === 0) opts.paths.push('/')
  return opts
}

/** The checked plan, or the reasons it is refused. */
export function planProbe(opts) {
  const problems = []
  let base = null
  try {
    base = new URL(opts.base ?? '')
    if (!/^https?:$/.test(base.protocol)) problems.push('the base must be http or https')
    if (!LOOPBACK.test(base.hostname)) problems.push(`refusing ${base.hostname}: only a local build may be probed`)
    if (base.pathname !== '/' || base.search) problems.push('give the base as an origin, and pages with --path')
  } catch {
    problems.push('give a base URL, such as --base http://localhost:3100')
  }
  const pages = []
  for (const p of opts.paths) {
    if (!p.startsWith('/') || p.startsWith('//')) problems.push(`not a path on the base: ${p}`)
    else if (SIDE_EFFECTS.test(p)) problems.push(`refusing ${p}: it records or changes something`)
    else if (base) pages.push(new URL(p, base).href)
  }
  return { ok: problems.length === 0, problems, origin: base?.origin ?? null, pages, viewports: VIEWPORTS, run: !!opts.run }
}

function readHtml(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return {
    textChars: text.length,
    h1: (html.match(/<h1[\s>]/gi) ?? []).length,
    scripts: (html.match(/<script[^>]+src=/gi) ?? []).length,
    styles: (html.match(/<link[^>]+rel=["']?stylesheet/gi) ?? []).length,
    images: (html.match(/<img[\s>]/gi) ?? []).length,
  }
}

async function timedGet(fetchImpl, url, now) {
  const started = now()
  const res = await fetchImpl(url, { method: 'GET', redirect: 'manual', headers: { 'cache-control': 'no-cache' } })
  const body = await res.text()
  return { status: res.status, ms: Math.round(now() - started), bytes: Buffer.byteLength(body), ...(res.headers.get('content-type')?.includes('html') ? readHtml(body) : {}) }
}

/** The installed browser, or why there is none. Never downloads one. */
export async function findBrowser(load = () => import('@playwright/test')) {
  try {
    const { chromium } = await load()
    const path = chromium.executablePath()
    return existsSync(path) ? { ok: true, chromium } : { ok: false, reason: `no browser at ${path}; not downloaded` }
  } catch (e) {
    return { ok: false, reason: `Playwright is not loadable: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function rendered(browser, origin, url, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
  const blocked = []
  await context.route('**/*', (route) => {
    const req = route.request()
    if (!['GET', 'HEAD'].includes(req.method()) || new URL(req.url()).origin !== origin) {
      blocked.push(`${req.method()} ${req.url()}`)
      return route.abort()
    }
    return route.continue()
  })
  const visit = async () => {
    const page = await context.newPage()
    const assets = { script: 0, stylesheet: 0, image: 0, font: 0, other: 0 }
    const failed = []
    let bytes = 0
    page.on('requestfinished', async (req) => {
      const kind = req.resourceType()
      assets[kind in assets ? kind : 'other'] += 1
      bytes += (await req.sizes().catch(() => ({ responseBodySize: 0 }))).responseBodySize
    })
    page.on('requestfailed', (req) => failed.push(req.url()))
    const started = Date.now()
    const res = await page.goto(url, { waitUntil: 'load' })
    const ms = Date.now() - started
    const content = await page.evaluate(() => ({
      textChars: document.body?.innerText.trim().length ?? 0,
      h1: document.querySelectorAll('h1').length,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    }))
    await page.close()
    return { status: res?.status() ?? null, ms, bytes, assets, failed, ...content }
  }
  const cold = await visit()
  const warm = await visit()
  await context.close()
  return { viewport: viewport.name, cold, warm, blocked }
}

export async function runProbe(plan, deps = {}) {
  if (!plan.ok) return { ok: false, problems: plan.problems }
  if (!plan.run) return { ok: true, dryRun: true, plan }
  const fetchImpl = deps.fetch ?? globalThis.fetch
  const now = deps.now ?? (() => performance.now())
  const found = await (deps.findBrowser ?? findBrowser)()
  const browser = found.ok ? await found.chromium.launch() : null
  const pages = []
  try {
    for (const url of plan.pages) {
      const http = { cold: await timedGet(fetchImpl, url, now), warm: await timedGet(fetchImpl, url, now) }
      const views = browser ? [] : null
      for (const viewport of browser ? plan.viewports : []) views.push(await rendered(browser, plan.origin, url, viewport))
      pages.push({ url, http, rendered: views ?? { blocked: found.reason } })
    }
  } finally {
    await browser?.close()
  }
  return { ok: true, dryRun: false, pages }
}

async function main() {
  const plan = planProbe(parseArgs(process.argv.slice(2)))
  const result = await runProbe(plan)
  console.log(JSON.stringify(result, null, 2))
  if (!result.ok) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
