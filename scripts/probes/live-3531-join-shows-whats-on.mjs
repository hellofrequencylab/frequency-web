// LIVE-3531: a signed-out visitor on the bare /join sees up to three upcoming events and one line on what
// Frequency is before the name box (frequ.co/signup: 10 taps, 0 accounts, Dec 11).
import { readFileSync } from 'node:fs'

const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const fails = []

if (!/const whatsOn = await getWhatsOn\(3\)/.test(page)) fails.push('page: bare /join branch does not read getWhatsOn(3)')
if (!/<FrequencyJoin\s+whatsOn=\{whatsOn\.ok \? whatsOn\.events : undefined\}/.test(page))
  fails.push('page: FrequencyJoin is not given whatsOn')
if (!/whatsOn\?: SiteEvent\[\]/.test(join)) fails.push('join: no whatsOn prop')
const block = join.match(/current\.id === 'join' && !claimFor && whatsOn[\s\S]*?\) : null\}/)
if (!block) fails.push('join: no what-is-on block on the join step')
else {
  if (!/data-join-whats-on/.test(block[0])) fails.push('join: block lacks data-join-whats-on')
  if (!/Free local gatherings across \{FOUNDING_PLACE\}/.test(block[0])) fails.push('join: no line on what Frequency is')
  if (!/whatsOn\.slice\(0, 3\)/.test(block[0])) fails.push('join: not capped at three events')
  if (!/<Link href=\{e\.href\}/.test(block[0])) fails.push('join: events are not links')
  const blockAt = join.indexOf(block[0])
  const formAt = join.indexOf("{current.id === 'join' && (\n              <form")
  if (formAt < 0 || blockAt > formAt) fails.push('join: block is not above the name form')
}

if (fails.length) {
  console.error('LIVE-3531 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3531 ok: bare /join shows three upcoming events above the name box')
