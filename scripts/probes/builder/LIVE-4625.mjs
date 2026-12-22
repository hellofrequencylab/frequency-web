// LIVE-4625 (child of LIVE-EDITOR-SHELL): three small faults the signed-in pass on /admin/editor found (LIVE-2573).
//   1. A centred Contact + hours block kept its icons on the left on a phone. Each row was a block-level flex box,
//      and a flex box ignores the section's text-align. The row is now a block holding one inline-flex line, so it
//      follows the section's alignment (left, centre or right) at every width.
//   2. The inspector's Notes tab wrapped its count under the word ("Notes" / "3"). The Frequency sheet now keeps an
//      inspector tab's label on one line, at every width, from a rule outside any media query.
//   3. The quick style bar sat under Vera's panel at 1440. Both were floated at the bottom of the canvas; LIVE-2616
//      moved the bar into the top bar. This probe pins that: the bar is in the header, Vera stays in the canvas, and
//      Vera's collapsed tab is unchanged.
// Run: node scripts/probes/builder/LIVE-4625.mjs
import fs from 'node:fs'

const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []

// 1. The contact rows follow the section's text-align.
const profile = read('components/page-editor/blocks/profile.tsx')
const start = profile.indexOf('export function SpaceContactBlock(')
const body = start < 0 ? '' : profile.slice(start, profile.indexOf('\n}\n', start))
if (!body) bad.push('SpaceContactBlock is gone from components/page-editor/blocks/profile.tsx')
else {
  const li = body.match(/<li key=\{i\} data-el=\{r\.el\} className=\{`([^`]*)`\}/)
  if (!li) bad.push('the Contact + hours row markup moved: re-point this probe')
  else if (/(^|\s)(flex|grid|inline-flex)(\s|$)/.test(li[1])) bad.push(`a Contact + hours row is a flex box (${li[1].trim()}), so a centred section keeps its icons on the left`)
  if (!/<span className="[^"]*\binline-flex\b[^"]*" data-contact-row>/.test(body)) bad.push('the icon and text of a Contact + hours row are not one inline-flex line that follows text-align')
}

// 2. The inspector tabs keep their labels on one line, at every width.
const sheet = read('app/themes/frequency/editor-shell.css').replace(/\/\*[\s\S]*?\*\//g, '')
// Every style rule with the at-rules around it; @layer is transparent, a media or container query is a condition.
const rules = []
{
  const stack = []
  let buf = ''
  for (const ch of sheet) {
    if (ch === '{') { stack.push(buf.trim()); buf = ''; continue }
    if (ch === '}') { const prelude = stack.pop(); if (prelude !== undefined && !prelude.startsWith('@')) rules.push({ prelude, text: buf, inside: [...stack] }); buf = ''; continue }
    buf += ch
  }
}
const conditional = (r) => r.inside.some((p) => /^@(media|container|supports)/.test(p))
const tabRule = rules.find((r) => !conditional(r) && /\.isub \.seg button$/.test(r.prelude) && /white-space\s*:\s*nowrap/.test(r.text))
if (!tabRule) bad.push('no unconditional rule keeps the inspector tab labels (.isub .seg button) on one line: "Notes 3" wraps')
if (/\.isub[^{]*\{[^}]*white-space\s*:\s*(normal|pre-wrap)/.test(sheet)) bad.push('a later rule lets the inspector tab labels wrap again')

// 3. The quick style bar is clear of Vera's panel, and Vera's collapsed tab is unchanged.
const shell = read('components/sites/editor/shell.tsx')
const top = shell.indexOf('<header className="top">'), stage = shell.indexOf('<main className="stage"')
const bar = shell.indexOf('{themeBar}', top), vera = shell.indexOf('<section className={`vera', stage)
if (top < 0 || stage < 0) bad.push('the Frequency editor top bar or canvas moved: re-point this probe')
else {
  if (bar < 0 || bar > stage) bad.push('the quick style bar left the top bar, where Vera\'s panel cannot cover it')
  if (vera < 0) bad.push('Vera\'s panel is no longer drawn inside the canvas')
}
if (!shell.includes('className="vera-orb vera-tab" aria-label="Show Vera" aria-expanded={false}')) bad.push('Vera\'s collapsed tab changed')

if (bad.length) { console.error('LIVE-4625:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-4625: contact rows follow the section alignment, the Notes tab stays on one line, and the quick style bar is clear of Vera')
