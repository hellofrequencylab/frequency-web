// LIVE-4242: the sale list follows the owner's 2026-12-16 22:01Z ruling: Bold off (Hearts on Fire's parent), Honey on,
// Royal Temple does not count as wearing the Temple kit, and Free Human Movement (house site) does not count on Honey.
import { readFileSync } from 'node:fs'

const sale = readFileSync('lib/theme/exclusive-sale.ts', 'utf8')
const fails = []
const sellable = (sale.match(/SELLABLE_THEMES[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'([a-z-]+)'/g)?.map((s) => s.slice(1, -1)) ?? []
if (sellable.slice().sort().join() !== 'cyberwitch,free-human,network-kit,temple-kit,travel') fails.push(`sells ${sellable.join(', ')}`)
if (!/'temple-kit': \['royaltemple'\]/.test(sale)) fails.push('Royal Temple still counts as wearing the Temple kit')
if (!/'free-human': \['freehumanmovement'\]/.test(sale)) fails.push('Free Human Movement still blocks a Honey sale')
if (!/WEARERS_THAT_DO_NOT_COUNT\[themeId\]/.test(sale)) fails.push('the worn check ignores the wearers that do not count')
if (fails.length) {
  console.error('LIVE-4242 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4242: Cyber Witch, Honey, Network kit, Temple kit and Travel are for sale; Bold is not')
