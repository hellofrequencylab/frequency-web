#!/usr/bin/env node
// PERF-045: a signed-out /events renders in the light public frame (app/(public)/events-public), not under
// the member layout, so a phone stops downloading the member shell's script to read the events list.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (p) => (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
const proxy = read('proxy.ts')
const rule = read('lib/nav/anon-events.ts')
const page = read('app/(public)/events-public/page.tsx')
const member = read('app/(main)/events/page.tsx')
const robots = read('app/robots.ts')
const bad = []
if (!/EVENTS_PUBLIC_PATH = '\/events-public'/.test(rule)) bad.push('no light public path for the events index')
if (!/if \(signedIn\) return null/.test(rule)) bad.push('the rewrite would also move members')
if (!/anonEventsRewrite\(pathname, !!user\)[\s\S]{0,200}NextResponse\.rewrite\(eventsUrl/.test(proxy)) bad.push('proxy.ts does not rewrite a signed-out /events')
if (!/<FqEventsBody data=\{data\} params=\{sp\} \/>/.test(page)) bad.push('the public page does not draw the events body')
if (!/pageContentMetadata\('\/events'/.test(page)) bad.push('the public page lost the /events metadata and canonical')
if (!/eventsListingSchema\(data\.sortedEvents\.slice\(0, LISTING_LD_CAP\)/.test(page) || !/eventsListingSchema\(data\.sortedEvents\.slice\(0, LISTING_LD_CAP\)/.test(member)) bad.push('the two pages do not carry the same capped event list for search')
if (/members\/shell\/members-shell/.test(page)) bad.push('the public page imports the member shell')
if (!/"\/events-public"/.test(robots)) bad.push('robots.ts does not keep crawlers off the internal path')
if (bad.length) {
  console.error(`PERF-045 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-045 ok: a signed-out /events renders in the light public frame at the same address')
