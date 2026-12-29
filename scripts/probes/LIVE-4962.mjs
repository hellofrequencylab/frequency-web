// LIVE-4962: Royal Temple (unpaid, owner 2026-12-29) cannot publish its website or wear Temple Kit.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const fails = []
const hold = read('lib/spaces/payment-hold.ts')
if (!hold.includes("'e4e224aa-966d-4cda-b748-e1209a633173'")) fails.push('Royal Temple is not on the payment hold list')
if (!/paymentHoldWebsiteRefusal\(auth\.spaceId\)/.test(read('app/(main)/spaces/[slug]/manage/layout/actions.ts'))) fails.push('setWebsitePublished does not ask the payment hold')
if (!/paymentHoldWebsiteRefusal\(auth\.space\.id\)/.test(read('lib/sites/editor/actions.ts'))) fails.push('the website editor publish does not ask the payment hold')
if (!/'temple-kit':\s*\['royaltemple'\]/.test(read('lib/theme/site-style.ts').split('THEME_BARRED_SITES')[1] ?? '')) fails.push('Royal Temple is not barred from Temple Kit')
if (!/barredFrom\(theme, slug\)/.test(read('lib/theme/site-style.ts'))) fails.push('mayWearTheme does not check the bar')
if (fails.length) { console.error(`LIVE-4962 FAIL: ${fails.join('; ')}`); process.exit(1) }
console.log('LIVE-4962 ok: Royal Temple cannot publish its website or wear Temple Kit')
