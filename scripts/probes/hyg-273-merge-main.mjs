// HYG-273: on 2026-12-17 seven theme threads made every open PR dirty, all on one-line lists (RETIRED_FROM_PICKERS,
// WEBSITE_THEMES_LIVE, the ThemeFeatureId union, MORE_PRIVATE_LAYOUT_PREFIXES, KIT_INDEX imports) and on two record
// entries added at the same spot. Hand merges dropped entries. Proves `pnpm merge:main` settles those exact shapes
// against the merge base (a removal stays removed, both additions kept) and leaves a real clash for a person.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
if (!existsSync('scripts/lib/merge-lists.mjs') || !existsSync('scripts/merge-main.mjs')) {
  console.error('HYG-273 FAIL: scripts/merge-main.mjs or scripts/lib/merge-lists.mjs is missing')
  process.exit(1)
}
const { mergeLine, resolveText } = await import('../lib/merge-lists.mjs')
const cases = [
  // Co-Work's release took cowork out while main added alloy.
  ["new Set(['copper-armory', 'celestial-table', 'shear', 'cowork', 'meld'])", "new Set(['copper-armory', 'celestial-table', 'shear', 'meld'])", "new Set(['copper-armory', 'alloy', 'celestial-table', 'shear', 'cowork', 'meld'])", "new Set(['copper-armory', 'alloy', 'celestial-table', 'shear', 'meld'])"],
  ["type T = 'free-human' | 'travel'", "type T = 'free-human' | 'travel' | 'cowork'", "type T = 'free-human' | 'travel' | 'celestial'", "type T = 'free-human' | 'travel' | 'cowork' | 'celestial'"],
  ["import { TRAVEL_KIT_INDEX, CELESTIAL_KIT_INDEX } from 'r'", "import { TRAVEL_KIT_INDEX, CELESTIAL_KIT_INDEX, COWORK_KIT_INDEX } from 'r'", "import { TRAVEL_KIT_INDEX, CELESTIAL_KIT_INDEX, CRAFTSMAN_KIT_INDEX } from 'r'", "import { TRAVEL_KIT_INDEX, CELESTIAL_KIT_INDEX, COWORK_KIT_INDEX, CRAFTSMAN_KIT_INDEX } from 'r'"],
  ["const P = ['travel-kit:', 'shear-kit:', 'cowork-kit:']", "const P = ['travel-kit:', 'shear-kit:', 'boutique-kit:', 'cowork-kit:']", "const P = ['alloy-kit:', 'travel-kit:', 'shear-kit:', 'cowork-kit:']", "const P = ['alloy-kit:', 'travel-kit:', 'shear-kit:', 'boutique-kit:', 'cowork-kit:']"],
  ["const n = 3", "const n = 4", "const n = 5", null],
]
for (const [base, ours, theirs, want] of cases) {
  const got = mergeLine(base, ours, theirs)
  if (got !== want) bad.push(`merge of ${JSON.stringify(ours)} with ${JSON.stringify(theirs)} gave ${JSON.stringify(got)}`)
}
// Two record entries added at the same spot: git cuts their shared closing lines out of the hunk.
const file = [
  'export const F = {', '  travel: {', "    name: 'Travel',", '  },',
  '<<<<<<< HEAD', '  cowork: {', "    name: 'Co-Work',", '    faq: [', "      ['Q?', 'A.'],", '||||||| base', '=======', '  celestial: {', "    name: 'Celestial',", '    faq: [', "      ['Q2?', 'A2.'],", '>>>>>>> main',
  "      ['Cost?', 'Free.'],", '    ],', '  },', '}', '',
].join('\n')
const { text, left } = resolveText(file)
const want = ['export const F = {', '  travel: {', "    name: 'Travel',", '  },', '  cowork: {', "    name: 'Co-Work',", '    faq: [', "      ['Q?', 'A.'],", "      ['Cost?', 'Free.'],", '    ],', '  },', '  celestial: {', "    name: 'Celestial',", '    faq: [', "      ['Q2?', 'A2.'],", "      ['Cost?', 'Free.'],", '    ],', '  },', '}', ''].join('\n')
if (left || text !== want) bad.push('two record entries added at the same spot were not stacked whole')
if (!/"merge:main": "node scripts\/merge-main\.mjs"/.test(readFileSync('package.json', 'utf8'))) bad.push('package.json has no merge:main script')
if (!/pnpm merge:main/.test(readFileSync('AGENTS.md', 'utf8'))) bad.push('AGENTS.md does not tell a branch to use pnpm merge:main')
if (bad.length) { console.error('HYG-273 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('HYG-273 ok: pnpm merge:main settles one-line theme list conflicts and stacked record entries, and leaves real clashes')
