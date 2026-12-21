// LIVE-4596: every Spotlight address Frequency shows or copies is a frequ.co short link (owner 2026-12-21).
// Fails while a Spotlight editor copies the long frequencylocal.com address, a share button copies
// frequencylocal.com/s/<code> in production, or a Space's Spotlight path collapses to the Space page.
import { readFileSync } from 'node:fs'
const read = (f) => readFileSync(f, 'utf8')
const fail = (m) => { console.error(m); process.exit(1) }

const pub = read('lib/qr/public-url.ts')
if (!/segs\[2\] === 'spotlight'/.test(pub)) fail("publicUrlFor collapses /spaces/<slug>/spotlight to the Space page")

const action = read('lib/share/short-link-actions.ts')
if (!action.includes('SHORT_LINK_ORIGIN') || !/abs:/.test(action)) fail('shortShareLink never returns the frequ.co link')
const hook = read('components/share/use-short-share-url.ts')
if (!hook.includes('hit.abs ??')) fail('share buttons still put the page origin in front of /s/<code>')

const spaceEditor = read('components/spotlight/space-spotlight-editor.tsx')
if (spaceEditor.includes('frequencylocal.com{href}') || !spaceEditor.includes('shortUrl')) fail('Space Spotlight editor still shows the long address')
const spacePage = read('app/(main)/spaces/[slug]/manage/spotlight/page.tsx')
if (!spacePage.includes('ensureShareLink')) fail('Space Spotlight page makes no short link')

const personalEditor = read('components/spotlight/spotlight-page-editor.tsx')
if (!personalEditor.includes('shortUrl ??')) fail('personal Spotlight Copy link copies the long address')
const personalPage = read('app/(main)/settings/profile/spotlight/page.tsx')
if (!personalPage.includes('ensureShareLink')) fail('personal Spotlight page makes no short link')

const codes = read('components/spaces/qr-splash-form.tsx')
if (codes.includes('Open /q/{code.slug}') || !codes.includes('shortLinkUrl')) fail('Space QR codes still show /q/<slug>')

// The NFC exception stays (LIVE-3494): tag links are never minted on frequ.co.
if (!read('lib/qr/links.ts').includes('export function appShortLinkUrl')) fail('NFC tag link helper is gone')
console.log('ok')
