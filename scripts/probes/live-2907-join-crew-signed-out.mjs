#!/usr/bin/env node
// LIVE-2907: a signed-out visitor who presses "Join Crew" on /pricing reaches sign-in with /upgrade as the
// destination, not the home page. The Crew card links to /upgrade (lib/pricing/pricing-grid.ts); the proxy must
// send a signed-out /upgrade to /sign-in?next=/upgrade before the (main) layout bounces it home.
import { readFileSync } from 'node:fs'

const bad = []
const proxy = readFileSync('proxy.ts', 'utf8')
const grid = readFileSync('lib/pricing/pricing-grid.ts', 'utf8')
const set = proxy.match(/const SESSION_ROUTES = new Set\(\[([^\]]*)\]\)/)
if (!set) bad.push('proxy.ts no longer declares SESSION_ROUTES as a Set literal')
else if (!/'\/upgrade'/.test(set[1])) bad.push('proxy.ts does not gate /upgrade, so a signed-out "Join Crew" lands on the home page')
if (!/isProtected[\s\S]{0,600}SESSION_ROUTES\.has\(/.test(proxy)) bad.push('proxy.ts no longer treats SESSION_ROUTES as protected')
if (!/if \(!user && isProtected\)[\s\S]{0,200}'\/sign-in'/.test(proxy)) bad.push('the protected branch no longer redirects to /sign-in')
if (!/label: 'Join Crew', href: '\/upgrade'/.test(grid)) bad.push('the /pricing Crew card no longer links to /upgrade; re-point this probe at its new door')
if (bad.length) {
  for (const m of bad) console.error('LIVE-2907: ' + m)
  process.exit(1)
}
console.log('✓ LIVE-2907: a signed-out "Join Crew" goes to sign-in with /upgrade as the next stop')
