#!/usr/bin/env node
// LIVE-3445 (follow-up to LIVE-3404, checked at 390px on 2026-12-10). On a phone the month chip printed "12:... Wo..."
// and an Agenda to-do row crushed its title to one letter beside its pills. Pins the consequence: under a 560px
// calendar the month chip drops its time and caption and spends the cell on the title, and an Agenda row's text
// takes its own line so the pills wrap under it.
import { existsSync, readFileSync } from 'node:fs'

const css = existsSync('app/themes/frequency/admin-pages.css') ? readFileSync('app/themes/frequency/admin-pages.css', 'utf8') : ''
const start = css.indexOf('@container calmain (max-width: 560px) {')
const block = start >= 0 ? css.slice(start, css.indexOf('\n}\n', start)) : ''
const bad = []
if (!block) bad.push('no phone rules for the calendar month')
if (!/\.cal-chip-time, \.cal-suite \.cal-chip-m \{ display: none; \}/.test(block)) bad.push('a phone month chip still spends its width on the time')
if (!/\.cal-chip:not\(\[data-band\]\) \.cal-chip-t \{[^}]*word-break: break-all/.test(block)) bad.push('a phone month title is still cut to a few letters and an ellipsis')
if (!/\.cal-arow \.cal-atext \{ flex: 1 1 calc\(100% - 24px\)/.test(block)) bad.push('an Agenda row title still shares its line with the pills on a phone')
if (bad.length) {
  console.error(`LIVE-3445 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3445 ok: on a phone the calendar month shows titles and Agenda rows wrap their pills')
