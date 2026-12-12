#!/usr/bin/env node
// LIVE-3671 (owner 2026-12-12, "publish only limits the code actually delivers"): the /pricing comparison never
// promises a number the product cannot keep. Email allowances fit under the 500-a-day per-Space throttle, the
// unenforced Playbooks count is off the page, and Crew's Vera reads fair use, not "Unlimited" or a daily cap.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []

const cap = Number(/export const DAILY_SEND_CAP = (\d+)/.exec(read('lib/spaces/email.ts'))?.[1])
if (!cap) bad.push('lib/spaces/email.ts has no DAILY_SEND_CAP')
const row = /space_email: \{ free: ([\d_]+), business: ([\d_]+), collective: ([\d_]+) \}/.exec(read('lib/pricing/meter-limits.ts'))
if (!row) bad.push('meter-limits.ts has no space_email row')
else {
  const [free, business, collective] = row.slice(1).map((n) => Number(n.replace(/_/g, '')))
  for (const [name, n] of [['free', free], ['business', business], ['collective', collective]]) {
    if (cap && n > cap * 30) bad.push(`space_email ${name} ${n} a month is more than ${cap} a day can send`)
  }
}

const grid = read('lib/pricing/pricing-grid.ts')
if (/key: 'crm\.playbooks'/.test(grid)) bad.push('the grid still publishes a Governed playbooks row')
if (!/follow-up playbooks/.test(grid)) bad.push('the CRM row does not name the playbooks it now shows')
const member = grid.slice(grid.indexOf('const MEMBER_GROUPS'))
if (!/key: 'vera_unlimited',[\s\S]{0,400}source: \{ from: 'vera' \}/.test(member)) bad.push('the member grid Vera row still reads the meter (Crew shows Unlimited)')
if (!/up to 500 a day per Space/.test(grid)) bad.push('the Email sends row does not say the daily per-Space limit')

if (bad.length) {
  console.error(`LIVE-3671 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3671 ok: every published email, Playbooks and Vera limit is one the product keeps.')
