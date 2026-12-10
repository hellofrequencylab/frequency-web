#!/usr/bin/env node
// LIVE-3387 (owner 2026-12-09: "This calendar color scheme is filthy"). Pins the consequence: the shared Space calendar
// paints from one token palette (a neutral sheet, a hairline, a sunken out-of-month step and ONE accent that is the
// Space's own or the theme's --fq-accent), so a Space style restyles it by tokens. No season tint on the month band,
// no lavender works hue or iridescent fill as the today/selection mark, no glass wash on the grid, and the header's
// tool buttons are the bordered kind, not the ringed selection cell.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const css = read('app/themes/frequency/admin-pages.css')
const start = css.indexOf('.cal-box {')
const end = css.indexOf('.cal-check', start)
// Project bars keep their kind hue (a Plan is a kind, like an Event chip); every other line is the frame.
const cal = start >= 0 && end > start ? css.slice(start, end).split('\n').filter((l) => !l.startsWith('.cal-pbar')).join('\n') : ''
if (!cal) bad.push('the calendar block is missing from admin-pages.css')
if (!/--cal-accent:\s*var\(--space-accent,\s*var\(--fq-accent\)\)/.test(cal)) bad.push('the calendar accent does not read the Space accent, then --fq-accent')
if (!/--cal-surface:\s*var\(--fq-/.test(cal)) bad.push('the calendar sheet is not a theme token')
for (const [re, why] of [
  [/var\(--color-cal-works\)/, 'the lavender works hue still marks today or the selection'],
  [/\[data-today\][^{]*\{[^}]*var\(--fq-pa\)/, 'today still wears the iridescent fill'],
  [/\.cal-day \{[^}]*--fq-surface-glass/, 'the day cells still wear the glass wash'],
  [/\.cal-mingress \{[^}]*font-serif/, 'the month line is still the serif script'],
  [/#[0-9a-fA-F]{3,8}\b/, 'a hard-coded hex colour in the calendar block'],
]) if (re.test(cal)) bad.push(why)
const month = read('components/calendar-suite/suite-month.tsx')
if (/SEASON_WASH|cal-wash/.test(month)) bad.push('the month band still paints a season tint')
for (const f of ['suite-header.tsx', 'suite-fullscreen.tsx']) {
  if (/variant="tinted"/.test(read(`components/calendar-suite/${f}`))) bad.push(`${f} still draws ringed (tinted) tool buttons`)
}

if (bad.length) {
  console.error(`LIVE-3387 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3387 ok: the Space calendar paints from one token palette with one accent')
