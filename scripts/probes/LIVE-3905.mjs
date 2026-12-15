// LIVE-3905: The Business of Community is taught by Daniel Tyack and Emily Rajcic as equals (owner 2026-12-15: "She and
// Daniel should be positioned equally, as experts, who hold an area of expertise"). The sales page names both in the
// hero, the workshop card and the guides section, each with a role, a bio and the area they hold, and both teach every
// session (owner card 2026-12-15, "Both lead every week"); no line says
// Daniel alone leads or refunds; Emily's portrait ships beside Daniel's.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const bad = []

const kit = read('components/frequency/site/pages/courses/business-of-community.tsx')
if (!/Taught live by <b>Daniel Tyack<\/b> and <b>Emily Rajcic<\/b>/.test(kit)) bad.push('the hero does not name both teachers')
if (!kit.includes("p('guide-emily')")) bad.push('the hero has no face for Emily')
if (!kit.includes('Four 90-minute sessions with Daniel and Emily')) bad.push('the workshop card names Daniel alone')
if (!/name: 'Emily Rajcic',\s*role: 'COO, Frequency'/.test(kit)) bad.push('the guides section has no Emily card with her role')
if (!/name: 'Daniel Tyack',\s*role: 'Founder, Frequency'/.test(kit)) bad.push('the guides section has no Daniel card with his role')
if ((kit.match(/holds: '/g) || []).length !== 2) bad.push('each guide does not name the area they hold')
if (!kit.includes('They teach every session together')) bad.push('the guides section does not say both teach every session')
if (kit.includes('Daniel leads every session')) bad.push('the page still says Daniel leads every session')
if (kit.includes("gridTemplateColumns: '1fr', maxWidth: 640")) bad.push('the guides grid is still forced to one card')

const faq = read('lib/page-editor/templates/business-of-community.ts')
if (faq.includes('Daniel refunds you')) bad.push('the FAQ says Daniel alone refunds')
if (faq.includes('A story from Daniel')) bad.push('the Presence beat says the story is always Daniel’s')

if (!existsSync(new URL('public/brand/frequency/photos/boc-guide-emily.jpg', root))) bad.push('Emily’s portrait is missing')

if (bad.length) {
  console.error('LIVE-3905 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3905 PASS')
