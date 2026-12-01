// SEC-049: event pages and feeds are hard to copy in bulk while search and AI engines keep full access.
// Checks the wiring a scraper meets: the proxy runs the guard, robots.txt walls the trap for every robot,
// both event templates carry the trap link, and the guard never refuses a search or AI answer engine.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const guard = read('lib/security/event-scrape-guard.ts')
if (!guard) bad.push('lib/security/event-scrape-guard.ts is missing')
const trap = guard.match(/export const TRAP_PATH = '([^']+)'/)?.[1]
if (!trap) bad.push('the guard names no TRAP_PATH')
if (!/guardEventRequest\(request, pathname, user !== null\)/.test(read('proxy.ts'))) bad.push('proxy.ts does not run guardEventRequest with the verified session')
if (trap && !read('app/robots.ts').includes(`"${trap}",`)) bad.push('robots.ts does not disallow the trap path, so a polite crawler could be caught')
for (const f of ['app/(main)/events/page.tsx', 'app/(public)/events/[slug]/page.tsx']) {
  if (!read(f).includes('<ScrapeTrapLink />')) bad.push(`${f} carries no trap link`)
}
const crawlers = guard.match(/export const KNOWN_CRAWLERS = \[([\s\S]*?)\]/)?.[1] ?? ''
for (const bot of ['Googlebot', 'bingbot', 'GPTBot', 'ClaudeBot', 'PerplexityBot']) {
  if (!crawlers.includes(`'${bot}'`)) bad.push(`${bot} is not a known crawler, so it could be slowed like a scraper`)
}
if (/AI_BLOCKED|ai-bot/.test(guard)) bad.push('the guard refuses AI agents, which the owner ruled out (stay indexable for search, SEO and GEO)')
if (bad.length) {
  console.error('SEC-049: ' + bad.join('; '))
  process.exit(1)
}
console.log('SEC-049: event scrape guard wired; search and AI engines keep access')
