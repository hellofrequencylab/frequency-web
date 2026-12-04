#!/usr/bin/env node
// BOOK-028: every Space's Book page has the /walkthrough shape. Passes only while (1) the booking branch of the
// Book page renders the BookingFocus head + full-width card instead of the old "Book a session" rail tile, (2)
// that head uses the Space's own heading face and tokens (no hex), and (3) a single service opens straight on
// its times with no list and no way back.
import fs from 'node:fs'

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const fails = []
const cta = read('components/widgets/entity/entity-cta.tsx')
const focus = read('components/spaces/booking-focus.tsx')
const member = read('components/spaces/booking-service-member.tsx')

const bookingBranch = cta.slice(cta.indexOf("if (ctaKind === 'booking')"), cta.indexOf("if (ctaKind === 'membership')"))
if (!/<BookingFocus[\s>]/.test(bookingBranch)) fails.push('the Book page booking branch does not render <BookingFocus>')
if (/<ModuleCard title="Book a session"/.test(bookingBranch)) fails.push('the Book page still wraps booking in the "Book a session" rail tile')
if (!/font-section/.test(focus)) fails.push('the booking head does not use the Space heading face (font-section)')
if (!/data-booking-card/.test(focus)) fails.push('no full-width booking card')
if (/#[0-9a-fA-F]{3,8}\b/.test(focus)) fails.push('hardcoded hex in booking-focus.tsx')
if (!/services\.length === 1/.test(member) || !/lockService \|\| onlyOne/.test(member)) fails.push('a single service does not open straight on its times')

if (fails.length) {
  console.error(`BOOK-028 failing:\n- ${fails.join('\n- ')}`)
  process.exit(1)
}
console.log('BOOK-028 ok: Space Book pages use the walkthrough shape')
