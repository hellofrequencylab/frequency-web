// JRN-043 (owner 2026-12-15, Journey rebuild Focus, harder steps): a practice step is the PracticeCard (one
// ring, one button: Start or Continue the timer, Log it for a Log it practice, Logged with what it paid), the
// StepBar offers the timer for a timer practice (the server refuses a one-tap log there, SCAN-723) and a
// refused check-off offers the move that fixes it; a wrong answer in a knowledge check shows that option's
// own reason when the author wrote one. Fails when any of those go.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-043: ${m}`); process.exit(1) }

const card = read('components/journey/v3/focus/step-practice.tsx')
if (!/data-practice="ready"/.test(card) || !/data-practice="logged"/.test(card)) fail('the practice card has no ready and logged states.')
if (!/mindless\.open\(\{ practiceId, autoStart: true, \.\.\.resume/.test(card)) fail('the card does not open the timer, resuming a banked partial.')
if (!/'Continue' : 'Start'/.test(card)) fail('a banked partial does not say Continue.')

const player = read('components/journey/v3/focus/focus-player.tsx')
if (/PracticeActions/.test(player)) fail('Focus still draws the old practice button.')
if (!/<PracticeCard\b/.test(player)) fail('Focus does not draw the practice card.')
if (!/data-step="practice"/.test(player) || !/'Start the timer'/.test(player)) fail('a timer practice has no Start the timer in the StepBar.')
if (!/refusal\.from === 'log' && usesTimer/.test(player)) fail('a refused log on a timer practice does not offer the timer.')
if (!/config\.reasons\?\.\[i\]/.test(player)) fail('a wrong answer does not show its own reason.')

const store = read('lib/journeys/store.ts')
if (!/reasons\?: \(string \| null\)\[\]/.test(store)) fail('a check cannot carry a reason per option.')
const save = read('app/(main)/journeys/[slug]/edit/actions.ts')
if (!/reasons: options\.map/.test(save)) fail('the editor save drops the reasons.')
