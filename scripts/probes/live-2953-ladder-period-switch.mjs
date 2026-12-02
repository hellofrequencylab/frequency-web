// LIVE-2953: the plan ladder's step prices follow the page's Monthly / Yearly switch.
// Consequence, read from the sheet: `.pl-fig{display:flex}` comes after the generic period hide rule with the
// same weight, so on Monthly every step showed its monthly AND its yearly price (seen live 2026-12-02). The
// ladder needs its own hide rule, as the cards have (.pm-price).
import { readFileSync } from 'node:fs'

const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const bad = []
if (!/\[data-period="month"\] \.pl-fig\[data-period-show="year"\]/.test(css)) bad.push('on Monthly the ladder still shows the yearly step prices')
if (!/\[data-period="year"\] \.pl-fig\[data-period-show="month"\]/.test(css)) bad.push('on Yearly the ladder may show the monthly step prices')

if (bad.length) {
  console.error(`LIVE-2953 fails:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2953 holds: each ladder step shows one price, the one the Monthly / Yearly switch picks.')
