// LIVE-3029: /launch-your-business opens with the builder above the fold. Consequence, read from the source: the
// theme, accent and niche rows sit on top of the preview they restyle (not three lines above the headline), the
// intro headline tops out at 64px, and while building the steps bar sits above the step card in the left column.
import { readFileSync } from 'node:fs'

const dir = 'components/frequency/site/pages/create-space'
const tsx = readFileSync(`${dir}/create-space-studio.tsx`, 'utf8')
const css = readFileSync(`${dir}/create-space.css`, 'utf8')
const bad = []
const top = tsx.indexOf('className="cs-top"')
const look = tsx.indexOf('<LookRows')
const preview = tsx.indexOf('className="cs-preview"')
if (!(look > preview && preview > top)) bad.push('the look rows still render above the headline, not over the preview')
const intro = css.match(/\.cs-grid\[data-mode="intro"\] \.cs-h1,\.cs-h1-line\{font-size:clamp\(\d+px,min\([^)]*\),(\d+)px\)/)
if (!intro || Number(intro[1]) > 64) bad.push(`the intro headline can still grow past 64px (${intro ? intro[1] : 'unknown'}px)`)
if (!/\.cs-grid\[data-mode="building"\] \.cs-steps\{grid-column:1;grid-row:2/.test(css)) bad.push('while building, the steps bar is not above the step card')
if (/align-content:center;container-type/.test(css)) bad.push('the hero still centres in a full-viewport box, floating the builder')

if (bad.length) {
  console.error(`LIVE-3029 fails:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3029 holds: look rows over the preview, compact headline, stepper above the card.')
