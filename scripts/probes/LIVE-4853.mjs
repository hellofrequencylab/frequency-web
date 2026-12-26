// LIVE-4853: the Network plan's member Spaces are Locations, never "chapters" (owner ruling 2026-12-26, ADR-2041).
// "Chapter" has one meaning left: the automatic badge on a Circle that runs a Program. This probe holds the
// consequence on Frequency's own surfaces: the Network console says Locations, the pricing copy never offers
// chapters, and NAMING.md records the rename. Routes, keys and ids keep the old spelling on purpose
// (/settings/chapters, space.chapters, network_chapter), so the probe reads display strings, not identifiers.
// Run: node scripts/probes/LIVE-4853.mjs
import fs from 'node:fs'

const bad = []
const read = (p) => fs.readFileSync(p, 'utf8')

// 1. The Network console area and its menu row.
const page = read('app/(main)/spaces/[slug]/settings/chapters/page.tsx')
if (!/export const metadata = \{ title: 'Locations' \}/.test(page)) bad.push('the Network console page title is not Locations')
if (/title="Chapters"/.test(page)) bad.push('the Network console page still has a Chapters heading')
const editor = read('app/(main)/spaces/[slug]/settings/billing/member-space-editor.tsx')
if (!editor.includes("net ? 'Add location' : 'Attach Space'")) bad.push('Plan and billing does not offer Add location')
if (/net \? '[^']*[Cc]hapter/.test(editor)) bad.push('Plan and billing still names a Network member Space a chapter')
const modules = read('lib/admin/modules/space-modules.ts')
if (!/id: 'space\.chapters', label: 'Locations'/.test(modules)) bad.push('the console menu row for the Network area is not labelled Locations')
const network = read('app/(main)/spaces/[slug]/network/page.tsx')
if (!network.includes('>Manage locations</Link>')) bad.push('the Network tab does not say Manage locations')

// 2. Pricing never sells chapters (identifiers like includedChapters and network_chapter are fine).
const pricing = [
  'app/(marketing)/pricing/pricing-faq.ts',
  'components/frequency/site/pages/pricing/frequency-pricing.tsx',
  'components/frequency/site/pages/pricing/plan-motion.tsx',
  'components/frequency/site/pages/pricing/tier-graphics.tsx',
  'components/frequency/site/pages/pricing/local-pricing-page.tsx',
  'components/pricing/member-pricing-box.tsx',
  'components/pricing/membership-plans.tsx',
  'lib/pricing/pricing-addons.ts',
  'lib/pricing/member-pricing.ts',
  'lib/pricing/plan-story.ts',
  'lib/pricing/pricing-page.ts',
  'lib/pricing/pricing-grid.ts',
  'lib/pricing/addon-links.ts',
]
for (const file of pricing) {
  const src = read(file)
  if (/Running chapters\?/.test(src)) bad.push(`${file} still asks "Running chapters?"`)
  if (/\/chapter\b(?!s\/)/.test(src.replace(/settings\/chapters/g, ''))) bad.push(`${file} still prices "/chapter"`)
  // A display word: "chapter" or "chapters" standing alone, not part of an identifier or a path. The one
  // Program line ("members start Chapters anywhere") is a Program Chapter and stays.
  for (const line of src.split('\n')) {
    if (/start Chapters anywhere/.test(line)) continue
    if (/(?<![\w./-])[Cc]hapters?(?![\w-])/.test(line)) { bad.push(`${file}: ${line.trim().slice(0, 100)}`); break }
  }
}

// 3. The naming canon records the rename.
const naming = read('docs/NAMING.md')
if (!/\*\*location\*\* is a member Space of a Network, renamed from chapters 2026-12-26 \(ADR-2041\)/.test(naming)) bad.push('NAMING.md does not record that a Network member Space is a location')
if (/sits below the fold \("Running chapters\?"\);/.test(naming)) bad.push('NAMING.md still gives the pricing line as "Running chapters?"')

// 4. The help article teaches the new words.
const help = read('content/help/spaces/network.md')
if (!/## Add a location/.test(help) || /Select \*\*Add chapter\*\*/.test(help)) bad.push('the Network help article still teaches Add chapter')

if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4853: the Network plan calls its member Spaces Locations')
