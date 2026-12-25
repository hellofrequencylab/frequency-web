// LIVE-4849: a headless network that never sets navigator.webdriver made 64% of GA4 sessions on Dec 10-24 2026,
// always on a 1280x1200 screen, so GA4 itself (and anyone reading it in the GA4 screens) counted it as visitors.
// This probe holds the consequence: the GA loader turns GA's own kill switch on for every screen size in
// GA_BOT_SCREENS before the first config call, the same way it does for an automated browser.
// Run: node scripts/probes/LIVE-4849.mjs
import fs from 'node:fs'

const bad = []
const list = fs.readFileSync('lib/analytics/bot-screens.ts', 'utf8').match(/GA_BOT_SCREENS[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? ''
if (!/'1280x1200'/.test(list)) bad.push('lib/analytics/bot-screens.ts no longer lists 1280x1200')
const loader = fs.readFileSync('lib/consent/cookie-consent.ts', 'utf8')
if (!/import \{ GA_BOT_SCREENS \} from '@\/lib\/analytics\/bot-screens'/.test(loader)) bad.push('the GA loader no longer reads GA_BOT_SCREENS')
if (!/B=\$\{JSON\.stringify\(GA_BOT_SCREENS\)\}/.test(loader)) bad.push('the loader script no longer carries the bot screen list')
const kill = loader.indexOf("B.indexOf(screen.width+'x'+screen.height)!==-1)window['ga-disable-'+ID]=true")
const config = loader.indexOf("gtag('config',ID")
if (kill === -1) bad.push('a bot screen no longer switches GA off')
else if (config !== -1 && kill > config) bad.push('the bot screen switch runs after the first config call, so one hit still goes out')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4849: GA4 sends nothing from a bot screen size')
