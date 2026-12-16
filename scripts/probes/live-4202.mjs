// LIVE-4202: "Own This Theme!" is one button (owner 2026-12-16: "The theme buyout upgrade should be a one button upsell").
// Consequence measured, from the tree:
//   1. THE OFFER. lib/theme/exclusive-sale.ts offers only the five themes the owner chose, only while the switch is on, no
//      other Space wears the theme (Travel's demo excepted) and nobody holds or owns it.
//   2. THE MONEY. One $997 platform charge through the checkout seam (checkoutReturnFields + resolveCheckoutSession), a held
//      row written before the session, metadata.kind 'theme_exclusive', settled once by the webhook and the on-page settle,
//      a late payer refunded under a fixed key, an expired session releasing the hold.
//   3. THE BUTTON. components/themes/own-this-theme-button.tsx renders the shared CheckoutPanel with a hosted fallback and
//      settles from its own success handler; the actions re-gate the caller as an editor of the Space.
//   4. THE SWITCH. THEME_EXCLUSIVES_ENABLED is read with envFlag, listed blank in .env.example, and gated in docs/RUNBOOKS.md.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const need = (file, re, why) => { if (!re.test(read(file))) fail.push(`${file}: ${why}`) }

const sale = 'lib/theme/exclusive-sale.ts'
// Owner 2026-12-16 22:01-22:06Z (LIVE-4242): Bold and Network off, Honey on; Program looks never sold.\nneed(sale, /SELLABLE_THEMES: readonly string\[\] = \['cyberwitch', 'free-human', 'temple-kit', 'travel'\]/, 'the sellable themes are not pinned')
need(sale, /envFlag\('THEME_EXCLUSIVES_ENABLED'\)[\s\S]{0,200}billingLive\(\)/, 'the sale is not behind the switch and live billing')
need(sale, /preferences->siteStyle->>theme[\s\S]{0,400}WEARERS_THAT_DO_NOT_COUNT/, 'a theme another Space wears is not refused')
need(sale, /THEME_EXCLUSIVE_PRICE_CENTS = 99700/, 'the price is not $997')
need(sale, /status: 'held'[\s\S]{0,1400}stripe\.checkout\.sessions\.create\(/, 'no hold is written before the session')
need(sale, /kind: KIND[\s\S]*checkoutReturnFields\(ui,[\s\S]*resolveCheckoutSession\(session, ui,/, 'the checkout bypasses the seam')
need(sale, /const KIND = 'theme_exclusive'/, 'the kind is not theme_exclusive')
need(sale, /\.update\(\{ status: 'sold'[\s\S]{0,200}\.in\('status', \['held', 'expired'\]\)/, 'the sale is not one conditional claim')
need(sale, /idempotencyKey: `theme-exclusive-refund:\$\{exclusiveId\}`/, 'a late payer is not refunded under a fixed key')
need('app/api/webhooks/stripe/route.ts', /await recordThemeExclusiveFromSession\(s\)/, 'the webhook does not settle a buyout')
need('app/api/webhooks/stripe/route.ts', /await abandonThemeExclusiveFromSession\(s\)/, 'an expired buyout keeps its hold')
need('lib/theme/exclusive-sale-actions.ts', /caps\.canEditProfile/, 'the actions do not gate the caller as an editor')
need('components/themes/own-this-theme-button.tsx', /<CheckoutPanel[\s\S]*onFellBack=\{fallBackToHosted\}[\s\S]*onPaid=\{sessionId \? \(\) => settleOwnThisTheme\(sessionId\)/, 'the button skips the shared panel, its fallback or its settle')
need('.env.example', /^THEME_EXCLUSIVES_ENABLED=$/m, 'the switch is not listed blank in .env.example')
need('docs/RUNBOOKS.md', /## Own This Theme! switch \(LIVE-4202\)[\s\S]*Gate before turning it on/, 'the switch has no activation gate in RUNBOOKS')
need('lib/theme/exclusive-sale.test.ts', /refunds a payment that landed after another Space bought the theme/, 'no test for the late payer')

if (fail.length) {
  console.error(`LIVE-4202: ${fail.length} problem(s):\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4202: one-button $997 buyout with hold, seam checkout, single settle and switch')
