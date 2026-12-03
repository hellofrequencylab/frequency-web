// LIVE-3028: the feature builders (/create-a-space, /post-your-event, /start-a-series, /free-spotlight,
// /launch-your-website, /email-marketing) open with the builder above the fold. Consequence, read from the source:
// the heading row spans the page and is compact, the step card and the live preview share one grid row (two columns
// from the first line), and the H1 is no longer a 72px poster that pushes the first field below a laptop fold.
import { readFileSync } from 'node:fs'

const dir = 'components/frequency/site/pages/feature-builder'
const tsx = readFileSync(`${dir}/feature-studio.tsx`, 'utf8')
const css = readFileSync(`${dir}/feature-studio.css`, 'utf8')
const bad = []
if (!/className="fb-head"/.test(tsx)) bad.push('no full-width heading row (fb-head): the heading still sits in the form column')
if (!/\.fb-head\{grid-column:1\/-1/.test(css)) bad.push('the heading row does not span both columns')
const h1 = css.match(/\.fb-h1\{font-size:clamp\(\d+px,[^,]+,(\d+)px\)/)
if (!h1 || Number(h1[1]) > 48) bad.push(`the H1 can still grow past 48px (${h1 ? h1[1] : 'unknown'}px)`)
if (/Step \{step \+ 1\} of/.test(tsx)) bad.push('the step card still repeats "Step N of M" under the stepper')
if (!/\.fb-preview\{position:sticky/.test(css)) bad.push('the preview does not stay beside the card while it fills in')

if (bad.length) {
  console.error(`LIVE-3028 fails:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3028 holds: compact heading row, step card and live preview side by side from the first line.')
