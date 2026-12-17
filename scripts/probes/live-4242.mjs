// LIVE-4242: the sale list follows the owner's 2026-12-16 rulings (22:01-22:06Z): only Cyber Witch, Honey, Temple kit and
// Travel sell (and Craftsman once offered: owner 2026-12-16 "For Sale: Craftsman", LIVE-4332; and Boutique, LIVE-4374); Bold, Network and every Program look stay free to use but never sell; Royal Temple does not count on the Temple kit.
import { readFileSync } from 'node:fs'

const sale = readFileSync('lib/theme/exclusive-sale.ts', 'utf8')
const fails = []
const sellable = (sale.match(/SELLABLE_THEMES[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'([a-z-]+)'/g)?.map((s) => s.slice(1, -1)) ?? []
if (sellable.slice().sort().join() !== 'boutique,craftsman,cyberwitch,free-human,temple-kit,travel') fails.push(`sells ${sellable.join(', ')}`)
if (!/'temple-kit': \['royaltemple'\]/.test(sale)) fails.push('Royal Temple still counts as wearing the Temple kit')
if (!/'free-human': \['freehumanmovement'\]/.test(sale)) fails.push('Free Human Movement blocks a Honey sale')
if (!/WEARERS_THAT_DO_NOT_COUNT\[themeId\]/.test(sale)) fails.push('the worn check ignores the wearers that do not count')
if (fails.length) {
  console.error('LIVE-4242 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4242: Boutique, Craftsman, Cyber Witch, Honey, Temple kit and Travel are for sale; nothing else is')
