// SCAN-1640 probe: the Non Profit card's "Get verified" on /pricing opens verification inside the Space for someone
// who already runs one. It went to /spaces/new?plan=nonprofit for everyone, the free builder headed "Always free",
// even though verifying is one form on Plan and billing (pricing paths audit 2026-12-16).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1640: ${m}`); process.exit(1) }
const links = readFileSync('lib/pricing/addon-links.ts', 'utf8')
if (!/nonprofit: \{[^}]*inSpace: '\/settings\/billing\/verify'/.test(links)) fail('there is no Get verified route to /settings/billing/verify')
if (!/start: '\/spaces\/new\?plan=nonprofit'/.test(links)) fail('someone with no Space no longer starts in the builder')
const grid = readFileSync('lib/pricing/pricing-grid.ts', 'utf8')
if (!/plan === 'nonprofit' \? \(addOnHref\('nonprofit'\)/.test(grid)) fail('the Non Profit card still links straight to the builder')
console.log('SCAN-1640: Get verified opens verification for an owner and the builder for everyone else')
