// LIVE-4204: the pay-first welcome step's theme upsell slot is the Own This Theme! button, for exactly the themes that
// can be sold. Before, ThemeUpsellSlot returned null (LIVE-4210 left it empty for this change).
import { readFileSync } from 'node:fs'

const slot = readFileSync('components/founder/theme-upsell-slot.tsx', 'utf8')
const sale = readFileSync('lib/theme/exclusive-sale.ts', 'utf8')
const fails = []
if (!/<OwnThisThemeButton spaceId=\{spaceId\} themeId=\{themeId\}/.test(slot)) fails.push('the slot does not render OwnThisThemeButton')
if (/\): null \{\s*return null\s*\}/.test(slot)) fails.push('the slot still returns null')
const sellable = (sale.match(/SELLABLE_THEMES[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'([a-z-]+)'/g)?.map((s) => s.slice(1, -1)) ?? []
const named = [...slot.matchAll(/^\s*'?([a-z-]+)'?: '[^']+',$/gm)].map((m) => m[1])
if (!sellable.length) fails.push('could not read SELLABLE_THEMES from lib/theme/exclusive-sale.ts')
if (sellable.slice().sort().join() !== named.slice().sort().join()) fails.push(`slot names ${named.join(', ')} but the sale sells ${sellable.join(', ')}`)
if (/launch-your-business|createSpaceHref/.test(slot)) fails.push('the upsell routes into the builder')
if (fails.length) {
  console.error('LIVE-4204 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4204: the welcome step offers Own This Theme! for the five sellable themes')
