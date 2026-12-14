// LIVE-3795: the two team onboarding cards sit on console Today. Consequence measured, from the tree:
// both are in the card catalog with a panel, Janitor holds the stuck card (Janitor only), and every built-in
// dashboard holds the viewer's own onboarding card, which renders nothing off the Team or past the layers.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const catalog = read('lib/dashboards/cards.ts')
if (!/key: 'onboarding-stuck',[^\n]*need: 'janitor'/.test(catalog)) fail.push('stuck card missing or not Janitor only')
if (!/key: 'my-onboarding',/.test(catalog)) fail.push('own onboarding card missing')
const index = read('components/dashboards/cards/index.tsx')
for (const k of ['my-onboarding', 'onboarding-stuck']) if (!index.includes(`'${k}': `)) fail.push(`no panel for ${k}`)
const config = read('lib/dashboards/config.ts')
const lists = [...config.matchAll(/cards: \[([^\]]*)\],/g)].map((m) => m[1])
if (lists.length < 3 || !lists.every((l) => l.includes("'my-onboarding'"))) fail.push('a built-in dashboard lacks the own onboarding card')
if (!lists.some((l) => l.includes("'site-watch'") && l.includes("'onboarding-stuck'"))) fail.push('Janitor lacks the stuck card')
const mine = read('components/dashboards/cards/my-onboarding.tsx')
if (!/!mine\.onTeam \|\| \(mine\.progress\.stage !== 'core' && mine\.progress\.stage !== 'layers'\)\) return null/.test(mine)) fail.push('own card not limited to core and layers')
if (!/catch \{/.test(read('components/dashboards/cards/onboarding-stuck.tsx'))) fail.push('stuck card does not catch a failed read')
if (fail.length) { console.error('LIVE-3795 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('LIVE-3795 ok')
