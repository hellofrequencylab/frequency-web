import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const home = readFileSync('components/frequency/site/pages/home/frequency-home.tsx', 'utf8')
assert.ok(home.includes("const hostHref = '/start/host'") && home.includes("const hostCta = 'Start free'"))
assert.ok(home.includes('You bring people together.') && home.includes('We help you keep it going.'))
assert.ok(home.includes('href={SITE.happening}') && home.includes('href={SITE.join}'))
const invitation = readFileSync('components/frequency/site/pages/funnel/host-hero.tsx', 'utf8')
assert.ok(invitation.includes("Date.parse('2027-01-19T18:00:00Z')") && invitation.includes('january && beforeTaster'))
assert.ok(home.includes("const guestCta = beta ? BETA_CTA : 'Join free'"))
assert.equal(home.match(/\{guestCta\}/g)?.length, 3)
