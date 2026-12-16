// LIVE-4140 probe: a floating panel in the admin console (the view bar's Show and filter panels) paints a solid
// card. The console turns every bordered bg-surface card into see-through glass, so without this rule the rows
// under an open menu showed through its words.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4140: ${m}`); process.exit(1) }
const css = readFileSync('app/themes/frequency/admin-pages.css', 'utf8')
const glass = css.indexOf('.border.bg-surface:not(:is([data-space-theme], [data-space-page]) *) {\n  background: var(--fq-glass-panel)')
const solid = css.search(/:is\(\.absolute, \.fixed\)\.border\.bg-surface:not\(:is\(\[data-space-theme\], \[data-space-page\]\) \*\) \{\n  background: var\(--fq-surface-card\);/)
if (glass < 0) fail('the glass card rule moved; re-check that floating panels still paint solid')
if (solid < 0) fail('a floating panel in the admin console is still see-through glass')
if (solid < glass) fail('the solid floating-panel rule must come after the glass rule to win')
const bar = readFileSync('components/work-views/view-bar.tsx', 'utf8')
if (!/<fieldset[^>]*className=\{`absolute [^`]*border [^`]*bg-surface/.test(bar)) fail('the view bar panel is no longer an absolute bordered surface; re-check the rule')
console.log('LIVE-4140: floating panels in the admin console paint a solid card')
