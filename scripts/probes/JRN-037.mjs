// JRN-037 (owner 2026-12-15, Journey rebuild Focus): with JOURNEY_V3 the Focus view is one step inside the
// shell, with the PlaceBar, the step and the StepBar; Mark complete turns into Next step in the same spot
// with Undo and "Was this clear?" between; progress is the shared what's-left line; a team task is drawn as
// its own beats, not a card. Fails when any of those go, or when the play page stops branching on the switch.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-037: ${m}`); process.exit(1) }

const page = read('app/(main)/journeys/[slug]/play/page.tsx')
if (!/journeyV3Enabled\(asWebRole\(caller\?\.web_role\)\)/.test(page)) fail('the play page does not read the JOURNEY_V3 switch.')
if (!/<FocusPlayer\b/.test(page) || !/<TaskBeats\b/.test(page)) fail('the play page does not render the rebuilt Focus view and task beats on the switch.')

const player = read('components/journey/v3/focus/focus-player.tsx')
for (const [re, why] of [
  [/className="jy-place"/, 'no PlaceBar'],
  [/className="jy-scroll"/, 'the step is not its own scrolling band'],
  [/whatsLeft\(live, selectedId\)/, 'progress does not read the shared what\'s-left count'],
  [/'Mark complete'/, 'no Mark complete'],
  [/Next step/, 'no Next step in the StepBar'],
  [/>\s*Undo\s*</, 'no Undo after a step is done'],
  [/<Clarity /, 'no "Was this clear?" after the work'],
  [/Log it and finish/, 'an unlogged practice has no Log it and finish'],
  [/Continue without logging/, 'an unlogged practice cannot move on'],
  [/Back to this \{unit\}/, 'a week that has not opened has no way back'],
  [/role="dialog" aria-modal="true" aria-label="Outline"/, 'the outline is not a dialog'],
]) if (!re.test(player)) fail(`Focus: ${why}.`)
if (/\bLock\b|locked yet|Locked|percent/.test(player.replace(/\/\/.*$/gm, '').replace(/locked/g, ''))) fail('Focus says locked or shows a percentage.')

const beats = read('components/journey/v3/focus/task-beats.tsx')
if (!/className="jy-beats"/.test(beats) || /rounded-card|border border-border/.test(beats)) fail('a team task is drawn as a card, not as the step\'s beats.')

const css = read('app/themes/frequency/members-journey.css')
if (!/\.jy-focusview \{display:flex;flex-direction:column;height:calc\(100dvh - var\(--fq-hdr/.test(css)) fail('the Focus view does not fill the viewport under the header, so the StepBar can cover the step.')
