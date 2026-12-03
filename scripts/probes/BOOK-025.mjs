// BOOK-025: the booking picker reads like the best schedulers (owner 2026-12-03, after Cal.com: "learn some things
// from cal.com and implement the tasty stuff"). Fails on the tree before: one stacked column, no time zone menu,
// no 12h / 24h switch, and the service details sat in a box above the calendar instead of beside it.
// Checks the consequence on every Book page (the Space Book tab, /walkthrough, a Space website): the picker sizes
// by its own width into details | month | times; the visitor can change the zone and the clock, kept on the
// device; open days are filled tiles with today marked; picking a time opens the confirm step with a way back;
// the service's details and the "With" choice live in the picker's first column.
import { readFileSync } from 'node:fs'

const r = (f) => readFileSync(f, 'utf8')
const bad = []
const picker = r('components/spaces/booking-picker.tsx')
const grid = r('components/spaces/booking-month-grid.tsx')
const member = r('components/spaces/booking-service-member.tsx')
if (!/className="@container" data-booking-picker/.test(picker) || !/@4xl:grid-cols-\[minmax\(0,15rem\)_minmax\(0,1fr\)_minmax\(0,13rem\)\]/.test(picker))
  bad.push('the picker has no three-column layout sized by its own width')
if (!/data-booking-tz/.test(picker) || !/writePref\(TZ_PREF, e\.target\.value\)/.test(picker)) bad.push('the visitor cannot change the time zone')
if (!/label="Clock"/.test(picker) || !/hourCycle: hours === '24' \? 'h23' : 'h12'/.test(picker)) bad.push('no 12h / 24h switch')
if (!/window\.localStorage\.setItem/.test(picker) || !/prefMemory/.test(picker)) bad.push('the choices are not kept on the device (with a fallback when storage is blocked)')
if (!/browserTimeZone = \(\) => pickedTz \?\? detectedTimeZone\(\)/.test(picker)) bad.push('a picked zone does not reach the booking emails')
if (!/Back to times/.test(picker)) bad.push('the confirm step has no way back to the times')
if (!/aside\?: ReactNode/.test(picker)) bad.push('the picker has no details column')
if (!/count > 0 && !active && 'bg-text\/10/.test(grid) || !/aria-current=\{isToday \? 'date' : undefined\}/.test(grid)) bad.push('open days are not filled tiles, or today is not marked')
if (!/aside=\{\s*<>\s*<BookingSummary service=\{selected\} \/>\s*\{repChoice\}/.test(member)) bad.push('the service details and the With choice are not in the first column')
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ BOOK-025: details | month | times, a time zone menu, 12h / 24h, filled day tiles and a confirm step with a way back')
